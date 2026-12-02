#!/usr/bin/env tsx
/**
 * Link event_type to email_template to prevent duplicates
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

async function link() {
  console.log('🔗 Linking event_type to custom template...\n')

  // Get template
  const { data: template } = await supabase
    .from('email_templates')
    .select('id, name, event_type_id')
    .ilike('name', '%Christmas%')
    .single()

  if (!template) {
    console.log('❌ No template found')
    return
  }

  console.log('📋 Template ID:', template.id)
  console.log('📋 Event Type ID:', template.event_type_id)

  // Update event_type to use this template as default
  const { error } = await supabase
    .from('event_types')
    .update({
      default_template_id: template.id
    })
    .eq('id', template.event_type_id)

  if (error) {
    console.error('❌ Failed to update:', error.message)
    return
  }

  console.log('✅ Linked event_type to template via default_template_id')
  console.log('\n🎄 Now Christmas will show ONCE (not duplicated)')
  console.log('   The custom template will be used instead of generic event card')
}

link().catch(console.error)
