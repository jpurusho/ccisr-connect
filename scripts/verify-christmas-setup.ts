#!/usr/bin/env tsx
/**
 * Verify Christmas setup across all tables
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

async function verify() {
  console.log('🔍 Verifying Christmas setup across all pages...\n')

  // 1. Event Type
  const { data: eventType } = await supabase
    .from('event_types')
    .select('id, name, icon, color_scheme, comm_type')
    .eq('name', 'Christmas Celebration')
    .single()

  console.log('1️⃣  EVENT TYPE (/event-types page)')
  if (eventType) {
    console.log('   ✅ Found: "Christmas Celebration"')
    console.log('   📋 Icon:', eventType.icon)
    console.log('   🎨 Colors:', JSON.stringify(eventType.color_scheme))
    console.log('   📧 Comm Type:', eventType.comm_type)
  } else {
    console.log('   ❌ Not found')
  }

  // 2. Event
  const { data: event } = await supabase
    .from('events')
    .select('id, title, start_date, end_date, default_time')
    .eq('event_type_id', eventType?.id || '')
    .single()

  console.log('\n2️⃣  EVENT (/calendar page)')
  if (event) {
    console.log('   ✅ Found:', event.title)
    console.log('   📅 Date Range:', event.start_date, 'to', event.end_date)
    console.log('   ⏰ Time:', event.default_time)
  } else {
    console.log('   ❌ Not found')
  }

  // 3. Event Instance
  const { data: instance } = await supabase
    .from('event_instances')
    .select('id, instance_date, instance_time, instance_subject, location_override')
    .eq('event_id', event?.id || '')
    .eq('instance_date', '2026-12-05')
    .single()

  console.log('\n3️⃣  EVENT INSTANCE (Calendar - Dec 5)')
  if (instance) {
    console.log('   ✅ Found: December 5, 2026')
    console.log('   ⏰ Time:', instance.instance_time)
    console.log('   📧 Subject:', instance.instance_subject)
    console.log('   📍 Location:', instance.location_override)
  } else {
    console.log('   ❌ Not found')
  }

  // 4. Email Template
  const { data: template } = await supabase
    .from('email_templates')
    .select('id, name, header_image_url, style_settings')
    .eq('event_type_id', eventType?.id || '')
    .single()

  console.log('\n4️⃣  EMAIL TEMPLATE (/templates page)')
  if (template) {
    console.log('   ✅ Found:', template.name)
    console.log('   🖼️  Banner:', template.header_image_url ? '✅ Set' : '❌ Missing')
    console.log('   🎨 Style Settings:', JSON.stringify(template.style_settings))
  } else {
    console.log('   ❌ Not found')
  }

  // 5. Composed Instance (Draft)
  const { data: draft } = await supabase
    .from('composed_instances')
    .select('id, name, week_start, subject')
    .eq('week_start', '2026-11-30')
    .eq('name', 'Christmas Celebration')
    .single()

  console.log('\n5️⃣  DRAFT (/dashboard page - week of Nov 30)')
  if (draft) {
    console.log('   ✅ Found:', draft.name)
    console.log('   📅 Week:', draft.week_start)
    console.log('   📧 Subject:', draft.subject)
  } else {
    console.log('   ❌ Not found')
  }

  console.log('\n' + '='.repeat(60))
  console.log('📱 WHERE TO FIND IT:')
  console.log('='.repeat(60))
  console.log('🔧 Event Types:    /event-types  or  /settings/event-types')
  console.log('📅 Calendar:       /calendar  (view Dec 5, 2026)')
  console.log('📧 Templates:      /templates  (edit styling)')
  console.log('🚀 Dashboard:      /dashboard  (send email)')
  console.log('\n💡 To send the email, go to Dashboard during week of Nov 30-Dec 6')
}

verify().catch(console.error)
