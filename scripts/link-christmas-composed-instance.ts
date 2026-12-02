#!/usr/bin/env tsx
/**
 * Link Christmas composed_instance to email_template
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
  console.log('🔗 Linking Christmas composed_instance to template...\n')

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

  // Get composed_instance
  const { data: ci } = await supabase
    .from('composed_instances')
    .select('*')
    .eq('week_start', '2026-11-30')
    .eq('name', 'Christmas Celebration')
    .single()

  if (!ci) {
    console.log('❌ No composed_instance found')
    return
  }

  console.log('📧 Composed Instance ID:', ci.id)
  console.log('   Current event_type_id:', ci.event_type_id)

  // Update to link to event_type
  const { error } = await supabase
    .from('composed_instances')
    .update({
      event_type_id: template.event_type_id,
    })
    .eq('id', ci.id)

  if (error) {
    console.error('❌ Failed to update:', error.message)
    return
  }

  console.log('✅ Linked composed_instance to event_type:', template.event_type_id)
  console.log('\n🎄 Now the dashboard will find and load the bannerImageUrl!')
  console.log('   Refresh the dashboard to see the change.')
}

link().catch(console.error)
