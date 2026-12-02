#!/usr/bin/env tsx
/**
 * Create Christmas Carol Service announcement
 * For families to sign up to perform special songs on Dec 20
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

async function createCarolService() {
  console.log('🎄 Creating Christmas Carol Service Announcement...\n')

  // Step 1: Create event type
  console.log('📋 Step 1: Creating event type...')

  const { data: eventType, error: eventTypeError } = await supabase
    .from('event_types')
    .insert({
      name: 'Christmas Carol Service',
      icon: '🎼',
      color_scheme: { primary: '#c41e3a', accent: '#d4af37' }, // Christmas red and gold
      comm_type: 'custom',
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

  // Step 2: Create event for Dec 20
  console.log('\n🎉 Step 2: Creating event...')

  const { data: event, error: eventError } = await supabase
    .from('events')
    .insert({
      event_type_id: eventTypeId,
      title: 'Christmas Carol Service - Sign Up to Perform',
      description: 'Families sign up to perform special songs during our Christmas Carol Service',
      start_date: '2026-12-20',
      end_date: '2026-12-20',
      default_time: '10:00:00', // Sunday service time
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

  // Step 3: Create event instance
  console.log('\n📅 Step 3: Creating event instance...')

  const { data: instance, error: instanceError } = await supabase
    .from('event_instances')
    .insert({
      event_id: eventId,
      instance_date: '2026-12-20',
      instance_time: '10:00:00',
      instance_subject: 'Sign Up for Christmas Carol Service - December 20th',
      status: 'confirmed',
    })
    .select('id')
    .single()

  if (instanceError || !instance) {
    console.error('❌ Failed to create instance:', instanceError?.message)
    process.exit(1)
  }

  console.log('✅ Created event instance:', instance.id)

  // Step 4: Create email template
  console.log('\n📧 Step 4: Creating email template...')

  const templateBody = JSON.stringify({
    title: 'Christmas Carol Service',
    subtitle: 'Sign Up to Perform Special Songs',
    emoji: '🎼',
    primaryColor: '#c41e3a',
    body: 'We invite families to sign up to perform special songs during our Christmas Carol Service on December 20th!',
    bodyHtml: `
<div style="margin-bottom: 24px; padding: 20px; background: linear-gradient(135deg, #fff5f5 0%, #fef9f3 100%); border-left: 4px solid #c41e3a; border-radius: 8px;">
  <p style="margin: 0 0 12px 0; font-size: 20px; font-weight: 700; color: #c41e3a;">🎼 Families Invited to Perform!</p>
  <p style="margin: 0; font-size: 16px; line-height: 1.6;">
    We are excited to invite families to participate in our Christmas Carol Service by performing special songs!
    This is a wonderful opportunity to share your musical talents and celebrate the birth of Christ together.
  </p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>📅 Service Details:</strong></p>
  <ul style="line-height: 1.8;">
    <li><strong>Date:</strong> Saturday, December 20th, 2026</li>
    <li><strong>What:</strong> Christmas Carol Service</li>
    <li><strong>Opportunity:</strong> Families can sign up to perform special songs</li>
    <li><strong>Format:</strong> Individual families or groups welcome</li>
  </ul>
</div>

<div style="margin-bottom: 24px; padding: 18px; background: #fff9e6; border-radius: 8px; border: 2px solid #d4af37;">
  <p style="margin: 0 0 12px 0; font-size: 18px; font-weight: 600; color: #856404;">📝 How to Sign Up</p>
  <p style="margin: 0 0 8px 0;">Please contact Prashanth Franklin to register your family:</p>
  <ul style="margin: 8px 0; line-height: 1.8;">
    <li><strong>Email:</strong> <a href="mailto:prashanth.franklin@gmail.com" style="color: #c41e3a; text-decoration: none;">prashanth.franklin@gmail.com</a></li>
    <li><strong>Phone:</strong> <a href="tel:4152974862" style="color: #c41e3a; text-decoration: none;">415-297-4862</a></li>
  </ul>
  <p style="margin: 12px 0 0 0; font-size: 14px; color: #856404;">
    Please include: family name, song title, and approximate length (2-4 minutes preferred)
  </p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>🎵 Song Ideas:</strong></p>
  <ul style="line-height: 1.8;">
    <li>Traditional Christmas carols</li>
    <li>Contemporary Christmas worship songs</li>
    <li>Multilingual Christmas songs</li>
    <li>Original arrangements welcome!</li>
  </ul>
</div>

<p style="text-align: center; font-size: 18px; font-style: italic; color: #c41e3a; margin-top: 24px;">
  Let us celebrate Christ's birth together through song! 🎄
</p>
`,
    message: 'Share your musical gifts this Christmas! Sign up your family to perform a special song during our Christmas Carol Service.',
    messageBgColor: '#fff5f5',
    messageTextColor: '#c41e3a',
    footerVerse: 'Make a joyful noise to the Lord, all the earth; break forth into joyous song and sing praises! - Psalm 98:4',
    footerVerseBgColor: '#c41e3a',
  })

  const { data: template, error: templateError } = await supabase
    .from('email_templates')
    .insert({
      event_type_id: eventTypeId,
      name: 'Christmas Carol Service - Sign Up',
      subject_template: 'Sign Up for Christmas Carol Service - December 20th',
      body_template: templateBody,
      style_settings: {
        headerColor: '#c41e3a',
        primaryColor: '#c41e3a',
        accentColor: '#d4af37',
        fontFamily: 'sans-serif',
      },
      is_active: true,
      is_default: false,
    })
    .select('id')
    .single()

  if (templateError || !template) {
    console.error('❌ Failed to create template:', templateError?.message)
    process.exit(1)
  }

  const templateId = template.id
  console.log('✅ Created email template:', templateId)

  // Step 5: Link event_type to template
  console.log('\n🔗 Step 5: Linking event_type to template...')

  const { error: linkError } = await supabase
    .from('event_types')
    .update({ default_template_id: templateId })
    .eq('id', eventTypeId)

  if (linkError) {
    console.error('⚠️  Warning: Could not link template:', linkError.message)
  } else {
    console.log('✅ Linked event_type to template')
  }

  // Step 6: Create composed_instance for CURRENT WEEK (immediate promotion)
  console.log('\n✨ Step 6: Creating email draft for current week...')

  const weekStart = '2026-11-29' // Current week (Nov 29 - Dec 5)

  const draftData = {
    title: 'Christmas Carol Service',
    subtitle: 'Sign Up to Perform Special Songs',
    emoji: '🎼',
    primaryColor: '#c41e3a',
    body: 'We invite families to sign up to perform special songs during our Christmas Carol Service on December 20th!',
    bodyHtml: `
<div style="margin-bottom: 24px; padding: 20px; background: linear-gradient(135deg, #fff5f5 0%, #fef9f3 100%); border-left: 4px solid #c41e3a; border-radius: 8px;">
  <p style="margin: 0 0 12px 0; font-size: 20px; font-weight: 700; color: #c41e3a;">🎼 Families Invited to Perform!</p>
  <p style="margin: 0; font-size: 16px; line-height: 1.6;">
    We are excited to invite families to participate in our Christmas Carol Service by performing special songs!
    This is a wonderful opportunity to share your musical talents and celebrate the birth of Christ together.
  </p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>📅 Service Details:</strong></p>
  <ul style="line-height: 1.8;">
    <li><strong>Date:</strong> Saturday, December 20th, 2026</li>
    <li><strong>What:</strong> Christmas Carol Service</li>
    <li><strong>Opportunity:</strong> Families can sign up to perform special songs</li>
    <li><strong>Format:</strong> Individual families or groups welcome</li>
  </ul>
</div>

<div style="margin-bottom: 24px; padding: 18px; background: #fff9e6; border-radius: 8px; border: 2px solid #d4af37;">
  <p style="margin: 0 0 12px 0; font-size: 18px; font-weight: 600; color: #856404;">📝 How to Sign Up</p>
  <p style="margin: 0 0 8px 0;">Please contact Prashanth Franklin to register your family:</p>
  <ul style="margin: 8px 0; line-height: 1.8;">
    <li><strong>Email:</strong> <a href="mailto:prashanth.franklin@gmail.com" style="color: #c41e3a; text-decoration: none;">prashanth.franklin@gmail.com</a></li>
    <li><strong>Phone:</strong> <a href="tel:4152974862" style="color: #c41e3a; text-decoration: none;">415-297-4862</a></li>
  </ul>
  <p style="margin: 12px 0 0 0; font-size: 14px; color: #856404;">
    Please include: family name, song title, and approximate length (2-4 minutes preferred)
  </p>
</div>

<div style="margin-bottom: 20px;">
  <p><strong>🎵 Song Ideas:</strong></p>
  <ul style="line-height: 1.8;">
    <li>Traditional Christmas carols</li>
    <li>Contemporary Christmas worship songs</li>
    <li>Multilingual Christmas songs</li>
    <li>Original arrangements welcome!</li>
  </ul>
</div>

<p style="text-align: center; font-size: 18px; font-style: italic; color: #c41e3a; margin-top: 24px;">
  Let us celebrate Christ's birth together through song! 🎄
</p>
`,
    message: 'Share your musical gifts this Christmas! Sign up your family to perform a special song during our Christmas Carol Service.',
    messageBgColor: '#fff5f5',
    messageTextColor: '#c41e3a',
    footerVerse: 'Make a joyful noise to the Lord, all the earth; break forth into joyous song and sing praises! - Psalm 98:4',
    footerVerseBgColor: '#c41e3a',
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
      week_start: weekStart,
      event_type_id: eventTypeId,
      template_type: 'custom',
      name: 'Christmas Carol Service',
      subject: 'Sign Up for Christmas Carol Service - December 20th',
      form_data: draftData,
      is_active: true,
    })

  if (draftError) {
    console.error('⚠️  Warning: Could not create draft:', draftError.message)
  } else {
    console.log('✅ Created email draft for current week')
  }

  console.log('\n' + '='.repeat(60))
  console.log('🎼 ✨ SUCCESS! Christmas Carol Service email ready! ✨ 🎼')
  console.log('='.repeat(60))
  console.log('\n📋 Summary:')
  console.log('   • Event: Christmas Carol Service')
  console.log('   • Date: December 20, 2026')
  console.log('   • Purpose: Families sign up to perform special songs')
  console.log('   • Contact: Prashanth Franklin')
  console.log('   • Email: prashanth.franklin@gmail.com')
  console.log('   • Phone: 415-297-4862')
  console.log('   • Theme: Christmas red (#c41e3a) and gold (#d4af37)')
  console.log('\n🌐 View on Dashboard:')
  console.log('   https://ccisr-connect.vercel.app/dashboard')
  console.log('   Available in current week - ready to send NOW!')
}

createCarolService().catch(console.error)
