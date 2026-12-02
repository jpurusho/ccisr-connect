#!/usr/bin/env tsx
/**
 * Create Christmas Carols event and email template
 * Applies all lessons learned from Christmas Celebration setup
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve } from 'path'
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

async function createChristmasCarols() {
  console.log('🎄 Creating Christmas Carols Event...\n')

  // Step 1: Upload the image
  console.log('📤 Step 1: Uploading flyer to Supabase Storage...')
  const imagePath = resolve(__dirname, '../public/christmas-carols-2026.png')
  const imageBuffer = readFileSync(imagePath)
  const storagePath = `flyers/christmas-carols-2026.png`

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

  // Step 2: Create event type with comm_type="custom" (CRITICAL!)
  console.log('\n📋 Step 2: Creating event type...')

  const { data: eventType, error: eventTypeError } = await supabase
    .from('event_types')
    .insert({
      name: 'Christmas Carols',
      icon: '🎵',
      color_scheme: { primary: '#1a4d2e', accent: '#d4af37' },
      comm_type: 'custom', // CRITICAL: Must be 'custom' for banner support
      is_active: true,
    })
    .select('id')
    .single()

  if (eventTypeError || !eventType) {
    console.error('❌ Failed to create event type:', eventTypeError?.message)
    process.exit(1)
  }

  const eventTypeId = eventType.id
  console.log('✅ Created event type:', eventTypeId)

  // Step 3: Create event for Dec 18-19
  console.log('\n🎉 Step 3: Creating event...')

  const { data: event, error: eventError } = await supabase
    .from('events')
    .insert({
      event_type_id: eventTypeId,
      title: 'Christmas Carols 2026',
      description: 'Join us for an evening of Christmas caroling in the neighborhood',
      start_date: '2026-12-18',
      end_date: '2026-12-19',
      default_time: '18:00:00', // 6 PM
      is_active: true,
      show_break_in_bulletin: false,
    })
    .select('id')
    .single()

  if (eventError || !event) {
    console.error('❌ Failed to create event:', eventError?.message)
    process.exit(1)
  }

  const eventId = event.id
  console.log('✅ Created event:', eventId)

  // Step 4: Create event instance for Dec 18 (Thursday)
  console.log('\n📅 Step 4: Creating event instance for December 18...')

  const { data: instance, error: instanceError } = await supabase
    .from('event_instances')
    .insert({
      event_id: eventId,
      instance_date: '2026-12-18',
      instance_time: '18:00:00',
      instance_subject: 'Christmas Carols - December 18th & 19th',
      status: 'confirmed',
    })
    .select('id')
    .single()

  if (instanceError || !instance) {
    console.error('❌ Failed to create instance:', instanceError?.message)
    process.exit(1)
  }

  console.log('✅ Created event instance:', instance.id)

  // Step 5: Create email template with is_default=FALSE and linked to event_type
  console.log('\n📧 Step 5: Creating email template...')

  const templateBody = JSON.stringify({
    title: 'Christmas Carols',
    subtitle: 'December 18th & 19th at 6:00 PM',
    emoji: '🎵',
    primaryColor: '#1a4d2e',
    body: 'Join us for a joyful evening of Christmas caroling! We will visit homes in our neighborhood, sharing the message of Christmas through song.',
    bodyHtml: `
<div style="margin-bottom: 20px;">
  <p><strong>Details:</strong></p>
  <ul>
    <li>🗓️ <strong>Dates:</strong> Thursday, December 18th & Friday, December 19th</li>
    <li>🕕 <strong>Time:</strong> 6:00 PM</li>
    <li>🎵 <strong>Activity:</strong> Neighborhood Christmas Caroling</li>
    <li>☕ <strong>Warmup:</strong> Hot chocolate and cookies provided!</li>
  </ul>
</div>

<div style="margin-bottom: 20px; padding: 16px; background: #f0f9f4; border-left: 4px solid #1a4d2e; border-radius: 4px;">
  <p style="margin: 0; font-weight: 600;">📝 Sign up to participate:</p>
  <p style="margin: 8px 0 0;">We need to know how many carolers to expect. Please sign up using the link below.</p>
  <p style="margin: 8px 0 0;"><em>(Signup link will be added soon)</em></p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>What to bring:</strong></p>
  <ul>
    <li>Warm clothing and comfortable shoes</li>
    <li>Song sheets will be provided</li>
    <li>Your joyful spirit! 🎄</li>
  </ul>
</div>

<p style="text-align: center; font-size: 18px; font-style: italic; color: #d4af37;">
  All ages welcome!
</p>
`,
    message: 'Spread Christmas joy through song! Join your church family for an evening of caroling in our community.',
    messageBgColor: '#f0f9f4',
    footerVerse: 'Sing to the Lord a new song; sing to the Lord, all the earth. - Psalm 96:1',
    footerVerseBgColor: '#1a4d2e',
  })

  const { data: template, error: templateError } = await supabase
    .from('email_templates')
    .insert({
      event_type_id: eventTypeId, // CRITICAL: Link to event_type
      name: 'Christmas Carols',
      subject_template: 'Christmas Carols - December 18th & 19th',
      body_template: templateBody,
      header_image_url: urlData.publicUrl,
      style_settings: {
        headerColor: '#1a4d2e',
        primaryColor: '#1a4d2e',
        accentColor: '#d4af37',
        fontFamily: 'sans-serif',
      },
      is_active: true,
      is_default: false, // CRITICAL: Must be FALSE for custom templates
    })
    .select('id')
    .single()

  if (templateError || !template) {
    console.error('❌ Failed to create template:', templateError?.message)
    process.exit(1)
  }

  const templateId = template.id
  console.log('✅ Created email template:', templateId)

  // Step 6: Link event_type to template (prevents duplicate cards)
  console.log('\n🔗 Step 6: Linking event_type to template...')

  const { error: linkError } = await supabase
    .from('event_types')
    .update({ default_template_id: templateId })
    .eq('id', eventTypeId)

  if (linkError) {
    console.error('⚠️  Warning: Could not link template:', linkError.message)
  } else {
    console.log('✅ Linked event_type to template')
  }

  // Step 7: Create composed_instance with CORRECT week_start (Sunday!)
  console.log('\n✨ Step 7: Creating email draft...')

  // Dec 18 is Thursday, so the week starts on Sunday Dec 14
  const weekStart = '2026-12-13' // Sunday before Dec 18

  const draftData = {
    title: 'Christmas Carols',
    subtitle: 'December 18th & 19th at 6:00 PM',
    emoji: '🎵',
    bannerImageUrl: urlData.publicUrl, // CRITICAL: Include banner URL
    primaryColor: '#1a4d2e',
    body: 'Join us for a joyful evening of Christmas caroling! We will visit homes in our neighborhood, sharing the message of Christmas through song.',
    bodyHtml: `
<div style="margin-bottom: 20px;">
  <p><strong>Details:</strong></p>
  <ul>
    <li>🗓️ <strong>Dates:</strong> Thursday, December 18th & Friday, December 19th</li>
    <li>🕕 <strong>Time:</strong> 6:00 PM</li>
    <li>🎵 <strong>Activity:</strong> Neighborhood Christmas Caroling</li>
    <li>☕ <strong>Warmup:</strong> Hot chocolate and cookies provided!</li>
  </ul>
</div>

<div style="margin-bottom: 20px; padding: 16px; background: #f0f9f4; border-left: 4px solid #1a4d2e; border-radius: 4px;">
  <p style="margin: 0; font-weight: 600;">📝 Sign up to participate:</p>
  <p style="margin: 8px 0 0;">We need to know how many carolers to expect. Please sign up using the link below.</p>
  <p style="margin: 8px 0 0;"><em>(Signup link will be added soon)</em></p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>What to bring:</strong></p>
  <ul>
    <li>Warm clothing and comfortable shoes</li>
    <li>Song sheets will be provided</li>
    <li>Your joyful spirit! 🎄</li>
  </ul>
</div>

<p style="text-align: center; font-size: 18px; font-style: italic; color: #d4af37;">
  All ages welcome!
</p>
`,
    message: 'Spread Christmas joy through song! Join your church family for an evening of caroling in our community.',
    messageBgColor: '#f0f9f4',
    footerVerse: 'Sing to the Lord a new song; sing to the Lord, all the earth. - Psalm 96:1',
    footerVerseBgColor: '#1a4d2e',
    headerTitle: '',
    headerSubtitle: '',
    headerEmoji: '',
    resourceLinks: [],
    customSections: [],
    flyerSections: [],
  }

  const { error: draftError } = await supabase
    .from('composed_instances')
    .insert({
      week_start: weekStart, // CRITICAL: Use Sunday
      event_type_id: eventTypeId, // CRITICAL: Link to event_type
      template_type: 'custom',
      name: 'Christmas Carols',
      subject: 'Christmas Carols - December 18th & 19th',
      form_data: draftData,
      is_active: true,
    })

  if (draftError) {
    console.error('⚠️  Warning: Could not create draft:', draftError.message)
  } else {
    console.log('✅ Created email draft for week of', weekStart)
  }

  console.log('\n' + '='.repeat(60))
  console.log('🎄 ✨ SUCCESS! Christmas Carols email is ready! ✨ 🎄')
  console.log('='.repeat(60))
  console.log('\n📋 Summary:')
  console.log('   • Event: Christmas Carols')
  console.log('   • Dates: December 18-19, 2026 at 6:00 PM')
  console.log('   • Banner Image:', urlData.publicUrl)
  console.log('   • Theme: Christmas green (#1a4d2e) and gold (#d4af37)')
  console.log('   • Week: Sunday', weekStart)
  console.log('\n📝 Next Steps:')
  console.log('   1. Create a signup form for carolers')
  console.log('   2. Update the email to add the signup link')
  console.log('   3. Preview and send!')
  console.log('\n🌐 View on Dashboard:')
  console.log('   https://ccisr-connect.vercel.app/dashboard')
  console.log('   (Navigate to week of Dec 13-19, 2026)')
}

createChristmasCarols().catch(console.error)
