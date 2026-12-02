#!/usr/bin/env tsx
/**
 * Check Christmas template is_default flag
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

async function check() {
  console.log('🔍 Checking Christmas template flags...\n')

  const { data: template } = await supabase
    .from('email_templates')
    .select('*')
    .ilike('name', '%Christmas%')
    .single()

  if (!template) {
    console.log('❌ No Christmas template found')
    return
  }

  console.log('📋 Template:', template.name)
  console.log('🏷️  is_default:', template.is_default)
  console.log('✅ is_active:', template.is_active)
  console.log('🆔 ID:', template.id)

  console.log('\n💡 Dashboard loads custom templates with:')
  console.log('   • is_default = FALSE')
  console.log('   • is_active != FALSE')

  if (template.is_default) {
    console.log('\n⚠️  PROBLEM: is_default is TRUE!')
    console.log('   This prevents it from showing as a custom template')
    console.log('   It will show as a generic event instead')
    console.log('\n🔧 FIX: Set is_default to FALSE')
  } else {
    console.log('\n✅ is_default is FALSE - correct!')
  }
}

check().catch(console.error)
