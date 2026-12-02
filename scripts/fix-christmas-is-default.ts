#!/usr/bin/env tsx
/**
 * Fix Christmas template is_default flag
 */

import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

async function fix() {
  console.log('🔧 Fixing Christmas template is_default flag...\n')

  const { data: template } = await supabase
    .from('email_templates')
    .select('id, name, is_default')
    .ilike('name', '%Christmas%')
    .single()

  if (!template) {
    console.log('❌ No Christmas template found')
    return
  }

  console.log('📋 Template:', template.name)
  console.log('🏷️  Current is_default:', template.is_default)

  const { error } = await supabase
    .from('email_templates')
    .update({ is_default: false })
    .eq('id', template.id)

  if (error) {
    console.error('❌ Failed to update:', error.message)
    return
  }

  console.log('✅ Updated is_default to FALSE')
  console.log('\n🎄 Now Christmas will show as a custom template with banner support!')
  console.log('   Refresh the dashboard to see the change.')
}

fix().catch(console.error)
