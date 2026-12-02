#!/usr/bin/env tsx
/**
 * Create Christmas Celebration Email
 * Uploads image to Supabase Storage and creates event + email configuration
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import * as dotenv from 'dotenv'

// Load environment variables
dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

if (!supabaseUrl || !serviceRoleKey) {
  console.error('❌ Missing Supabase credentials')
  process.exit(1)
}

// Use service role for admin access
const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

async function createChristmasEmail() {
  console.log('🎄 Creating Christmas Celebration Email...\n')

  // Step 1: Upload the image
  console.log('📤 Step 1: Uploading flyer to Supabase Storage...')
  const imagePath = resolve(__dirname, '../public/christmas-celebration-2026.png')
  const imageBuffer = readFileSync(imagePath)
  const storagePath = `flyers/christmas-celebration-2026.png`

  const { error: uploadError } = await supabase.storage
    .from('card-images')
    .upload(storagePath, imageBuffer, {
      contentType: 'image/png',
      upsert: true,
    })

  if (uploadError) {
    console.error('❌ Upload failed:', uploadError.message)
    process.exit(1)
  }

  const { data: urlData } = supabase.storage
    .from('card-images')
    .getPublicUrl(storagePath)

  console.log('✅ Image uploaded:', urlData.publicUrl)

  // Step 2: Find or create event type for Christmas
  console.log('\n📋 Step 2: Setting up event type...')

  let eventTypeId: string
  const { data: existingEventType } = await supabase
    .from('event_types')
    .select('id')
    .eq('name', 'Christmas Celebration')
    .single()

  if (existingEventType) {
    eventTypeId = existingEventType.id
    console.log('✅ Found existing event type:', eventTypeId)
  } else {
    const { data: newEventType, error: eventTypeError } = await supabase
      .from('event_types')
      .insert({
        name: 'Christmas Celebration',
        icon: 'Gift',
        color_scheme: { primary: '#1a4d2e', accent: '#d4af37' },
        comm_type: 'custom',
        is_active: true,
      })
      .select('id')
      .single()

    if (eventTypeError || !newEventType) {
      console.error('❌ Failed to create event type:', eventTypeError?.message)
      process.exit(1)
    }

    eventTypeId = newEventType.id
    console.log('✅ Created new event type:', eventTypeId)
  }

  // Step 3: Find or create event
  console.log('\n🎉 Step 3: Setting up event...')

  let eventId: string
  const { data: existingEvent } = await supabase
    .from('events')
    .select('id')
    .eq('event_type_id', eventTypeId)
    .single()

  if (existingEvent) {
    eventId = existingEvent.id
    console.log('✅ Found existing event:', eventId)
  } else {
    const { data: newEvent, error: eventError } = await supabase
      .from('events')
      .insert({
        event_type_id: eventTypeId,
        title: 'Christmas Celebration 2026',
        description: 'Annual Christmas celebration with music, food, and fellowship',
        default_time: '17:00:00',
        start_date: '2026-12-05',
        end_date: '2026-12-05',
        recurrence_rule: null, // One-time event
        is_active: true,
        show_break_in_bulletin: false,
      })
      .select('id')
      .single()

    if (eventError || !newEvent) {
      console.error('❌ Failed to create event:', eventError?.message)
      process.exit(1)
    }

    eventId = newEvent.id
    console.log('✅ Created new event:', eventId)
  }

  // Step 4: Create event instance for December 5th
  console.log('\n📅 Step 4: Creating event instance for December 5, 2026...')

  const instanceDate = '2026-12-05'
  const instanceTime = '17:00:00' // 5 PM

  const { data: existingInstance } = await supabase
    .from('event_instances')
    .select('id')
    .eq('event_id', eventId)
    .eq('instance_date', instanceDate)
    .single()

  let instanceId: string

  if (existingInstance) {
    instanceId = existingInstance.id
    console.log('✅ Found existing instance:', instanceId)

    // Update it with our details
    const { error: updateError } = await supabase
      .from('event_instances')
      .update({
        instance_time: instanceTime,
        instance_subject: 'Christmas Celebration - December 5th at 5 PM',
        location_override: '2500 Positano Parkway, Dublin, CA 94568',
        status: 'confirmed',
      })
      .eq('id', instanceId)

    if (updateError) {
      console.error('⚠️  Warning: Could not update instance:', updateError.message)
    }
  } else {
    const { data: newInstance, error: instanceError } = await supabase
      .from('event_instances')
      .insert({
        event_id: eventId,
        instance_date: instanceDate,
        instance_time: instanceTime,
        instance_subject: 'Christmas Celebration - December 5th at 5 PM',
        location_override: '2500 Positano Parkway, Dublin, CA 94568',
        status: 'confirmed',
      })
      .select('id')
      .single()

    if (instanceError || !newInstance) {
      console.error('❌ Failed to create instance:', instanceError?.message)
      process.exit(1)
    }

    instanceId = newInstance.id
    console.log('✅ Created event instance:', instanceId)
  }

  // Step 5: Create email template
  console.log('\n📧 Step 5: Creating email template...')

  const { data: existingTemplate } = await supabase
    .from('email_templates')
    .select('id')
    .eq('event_type_id', eventTypeId)
    .single()

  let templateId: string

  const templateBody = `
<div style="margin-bottom: 20px;">
  <p><strong>Program:</strong></p>
  <ul>
    <li>Multilingual Songs</li>
    <li>Kids Musical</li>
    <li>Youth Skit</li>
    <li>Christmas Story</li>
    <li>Cultural Dance</li>
    <li>Goodie Bags</li>
    <li>Indian Food</li>
  </ul>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>Address:</strong><br/>
  2500 Positano Parkway, Dublin, CA 94568</p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>More Info:</strong><br/>
  650-996-5860, 408-480-7124, 408-368-0656</p>
</div>

<p style="text-align: center; font-size: 18px; font-style: italic; color: #d4af37;">
  All are welcome
</p>
`

  if (existingTemplate) {
    templateId = existingTemplate.id
    console.log('✅ Found existing template:', templateId)

    // Update with Christmas design
    await supabase
      .from('email_templates')
      .update({
        subject_template: 'Christmas Celebration - December 5th at 5 PM',
        body_template: templateBody,
        header_image_url: urlData.publicUrl,
        style_settings: {
          headerColor: '#1a4d2e',
          primaryColor: '#1a4d2e',
          accentColor: '#d4af37',
        }
      })
      .eq('id', templateId)
  } else {
    const { data: newTemplate, error: templateError } = await supabase
      .from('email_templates')
      .insert({
        event_type_id: eventTypeId,
        name: 'Christmas Celebration Template',
        subject_template: 'Christmas Celebration - December 5th at 5 PM',
        body_template: templateBody,
        header_image_url: urlData.publicUrl,
        style_settings: {
          headerColor: '#1a4d2e',
          primaryColor: '#1a4d2e',
          accentColor: '#d4af37',
        },
        is_active: true,
        is_default: true,
      })
      .select('id')
      .single()

    if (templateError || !newTemplate) {
      console.error('❌ Failed to create template:', templateError?.message)
      process.exit(1)
    }

    templateId = newTemplate.id
    console.log('✅ Created email template:', templateId)
  }

  // Step 6: Create composed instance (draft) for the week
  console.log('\n✨ Step 6: Creating email draft with Christmas styling...')

  const weekStart = '2026-11-30' // Monday of the week containing Dec 5

  const draftData = {
    bannerImageUrl: urlData.publicUrl,
    primaryColor: '#1a4d2e',
    title: 'Christmas Celebration',
    subtitle: 'December 5th at 5 PM',
    bodyHtml: templateBody,
    message: 'Join us for a wonderful evening of celebration, worship, and fellowship as we celebrate the birth of our Savior!',
    footerVerse: 'For unto us a child is born, unto us a son is given. - Isaiah 9:6',
    messageBgColor: '#f0f9f4',
    footerBgColor: '#1a4d2e',
  }

  const { data: existingDraft } = await supabase
    .from('composed_instances')
    .select('id')
    .eq('week_start', weekStart)
    .eq('template_type', 'custom')
    .single()

  if (existingDraft) {
    console.log('✅ Updating existing draft')
    await supabase
      .from('composed_instances')
      .update({
        form_data: draftData,
        subject: 'Christmas Celebration - December 5th at 5 PM',
        style_overrides: {
          primaryColor: '#1a4d2e',
          headerColor: '#1a4d2e',
        }
      })
      .eq('id', existingDraft.id)
  } else {
    const { error: draftError } = await supabase
      .from('composed_instances')
      .insert({
        week_start: weekStart,
        template_type: 'custom',
        name: 'Christmas Celebration',
        subject: 'Christmas Celebration - December 5th at 5 PM',
        form_data: draftData,
        style_overrides: {
          primaryColor: '#1a4d2e',
          headerColor: '#1a4d2e',
        },
        is_active: true,
      })

    if (draftError) {
      console.error('⚠️  Warning: Could not create draft:', draftError.message)
    } else {
      console.log('✅ Created email draft')
    }
  }

  console.log('\n🎄 ✨ SUCCESS! Christmas email is ready! ✨ 🎄')
  console.log('\n📋 Summary:')
  console.log('   • Event Type: Christmas Celebration')
  console.log('   • Event Date: December 5, 2026 at 5:00 PM')
  console.log('   • Location: 2500 Positano Parkway, Dublin, CA 94568')
  console.log('   • Banner Image:', urlData.publicUrl)
  console.log('   • Theme Colors: Deep Green (#1a4d2e) and Gold (#d4af37)')
  console.log('\n🌐 View on Dashboard:')
  console.log('   https://ccisr-connect.vercel.app/dashboard')
  console.log('\n✅ The email is ready to preview and send!')
}

createChristmasEmail().catch(console.error)
