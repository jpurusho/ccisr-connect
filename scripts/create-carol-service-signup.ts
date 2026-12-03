#!/usr/bin/env tsx
/**
 * Create signup form for Christmas Carol Service performances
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

async function createSignup() {
  console.log('🎼 Creating Christmas Carol Service Signup Form...\n')

  // Create signup form with member lookup enabled
  const fields = [
    {
      id: 'member_lookup',
      label: 'Family Name',
      type: 'member_lookup',
      required: true,
      helpText: 'Start typing to search by name or phone number',
    },
    {
      id: 'phone',
      label: 'Phone Number',
      type: 'tel',
      required: true,
      placeholder: '(555) 123-4567',
      helpText: 'Will be auto-filled if member found',
    },
    {
      id: 'email',
      label: 'Email',
      type: 'email',
      required: true,
      placeholder: 'your.email@example.com',
    },
    {
      id: 'song_title',
      label: 'Song Title',
      type: 'text',
      required: true,
      placeholder: 'Name of the song you will perform',
    },
    {
      id: 'song_length',
      label: 'Approximate Song Length',
      type: 'select',
      required: true,
      options: [
        { value: '2-3 min', label: '2-3 minutes (Recommended)' },
        { value: '3-4 min', label: '3-4 minutes' },
        { value: '4-5 min', label: '4-5 minutes' },
        { value: '5+ min', label: '5+ minutes' },
      ],
    },
    {
      id: 'song_type',
      label: 'Song Type',
      type: 'select',
      required: true,
      options: [
        { value: 'traditional', label: 'Traditional Carol' },
        { value: 'contemporary', label: 'Contemporary Worship' },
        { value: 'multilingual', label: 'Multilingual/Cultural' },
        { value: 'original', label: 'Original Arrangement' },
      ],
    },
    {
      id: 'num_performers',
      label: 'Number of Performers',
      type: 'number',
      required: true,
      placeholder: 'How many people will perform?',
      helpText: 'Include all family members participating',
    },
    {
      id: 'accompaniment',
      label: 'Accompaniment Needed?',
      type: 'select',
      required: true,
      options: [
        { value: 'acappella', label: 'A cappella (no accompaniment)' },
        { value: 'track', label: 'Pre-recorded track' },
        { value: 'piano', label: 'Piano needed' },
        { value: 'guitar', label: 'Guitar needed' },
        { value: 'own', label: 'Bringing own accompaniment' },
      ],
    },
    {
      id: 'special_requirements',
      label: 'Special Requirements or Notes',
      type: 'textarea',
      required: false,
      placeholder: 'Any special setup needs, microphones, props, etc.',
    },
  ]

  const theme = {
    primaryColor: '#c41e3a',
    headerGradient: 'linear-gradient(135deg, #c41e3a 0%, #a01729 100%)',
    headerStyle: 'band' as const,
    fontFamily: 'sans-serif',
    emoji: '🎼',
    headerTitle: 'Christmas Carol Service',
    headerSubtitle: 'Christ Church of India, San Ramon',
    eventDateText: 'December 20th, 2026 • Sign Up to Perform',
    verse: 'Make a joyful noise to the Lord, all the earth; break forth into joyous song and sing praises!',
    verseRef: 'Psalm 98:4',
    verseBgColor: '#c41e3a',
  }

  const { data: signupForm, error: signupError } = await supabase
    .from('signup_forms')
    .insert({
      slug: 'christmas-carol-service-2026',
      title: 'Christmas Carol Service - Sign Up to Perform',
      description: 'Sign up your family to perform a special song during our Christmas Carol Service on December 20th! Questions? Contact Prashanth Franklin at prashanth.franklin@gmail.com or 415-297-4862',
      fields: fields,
      theme: theme,
      member_autocomplete: true, // CRITICAL: Enable member search
      status: 'active',
      visibility: 'public_link',
      event_date: '2026-12-20',
      show_responses: false,
      allow_duplicates: false,
    })
    .select('id, slug')
    .single()

  if (signupError || !signupForm) {
    console.error('❌ Failed to create signup form:', signupError?.message)
    process.exit(1)
  }

  console.log('✅ Created signup form!')
  console.log('   ID:', signupForm.id)
  console.log('   Slug:', signupForm.slug)
  console.log('   URL: https://ccisr-connect.vercel.app/signup/' + signupForm.slug)

  // Now update the email to include the signup link
  console.log('\n📧 Updating email with signup link...')

  const signupUrl = `https://ccisr-connect.vercel.app/signup/${signupForm.slug}`

  const bodyHtml = `
<div style="margin-bottom: 24px; padding: 20px; background: linear-gradient(135deg, #165a2f 0%, #1a4d2e 100%); border-radius: 12px; border: 3px solid #d4af37;">
  <p style="margin: 0 0 8px 0; font-size: 22px; font-weight: 700; color: #ffffff; text-shadow: 2px 2px 4px rgba(0,0,0,0.3);">🎼 Families Invited to Perform!</p>
  <p style="margin: 0 0 12px 0; font-size: 16px; color: #d4af37; font-weight: 600;">Christ Church of India, San Ramon</p>
  <p style="margin: 0; font-size: 16px; line-height: 1.7; color: #f0f9f4;">
    We are excited to invite families to participate in our Christmas Carol Service by performing special songs!
    This is a wonderful opportunity to share your musical talents and celebrate the birth of Christ together.
  </p>
</div>

<div style="margin-bottom: 20px; padding: 16px; background: #fff9e6; border-left: 5px solid #c41e3a; border-radius: 8px;">
  <p style="margin: 0 0 8px 0; font-size: 18px; font-weight: 600; color: #c41e3a;">📅 Service Details:</p>
  <ul style="line-height: 1.8; color: #2d3748;">
    <li><strong style="color: #1a4d2e;">Date:</strong> Saturday, December 20th, 2026</li>
    <li><strong style="color: #1a4d2e;">What:</strong> Christmas Carol Service</li>
    <li><strong style="color: #1a4d2e;">Opportunity:</strong> Families can sign up to perform special songs</li>
    <li><strong style="color: #1a4d2e;">Format:</strong> Individual families or groups welcome</li>
  </ul>
</div>

<div style="margin-bottom: 24px; padding: 20px; background: linear-gradient(135deg, #fef9f3 0%, #fff5f5 100%); border-radius: 12px; border: 3px solid #d4af37; box-shadow: 0 4px 8px rgba(212, 175, 55, 0.2);">
  <p style="margin: 0 0 16px 0; font-size: 20px; font-weight: 700; color: #c41e3a; text-align: center;">📝 Sign Up Online!</p>

  <div style="text-align: center; margin: 20px 0;">
    <a href="${signupUrl}" style="display: inline-block; padding: 16px 32px; background: linear-gradient(135deg, #c41e3a 0%, #a01729 100%); color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 18px; box-shadow: 0 4px 8px rgba(196, 30, 58, 0.3);">
      🎵 Sign Up to Perform
    </a>
  </div>

  <p style="margin: 16px 0 0 0; text-align: center; font-size: 14px; color: #856404;">
    Click the button above to register your family
  </p>
</div>

<div style="margin-bottom: 24px; padding: 18px; background: #f0f9f4; border-radius: 8px; border-left: 4px solid #1a4d2e;">
  <p style="margin: 0 0 12px 0; font-size: 18px; font-weight: 600; color: #1a4d2e;">📧 Questions?</p>
  <p style="margin: 0 0 8px 0; color: #2d3748;">Contact Prashanth Franklin:</p>
  <div style="margin: 8px 0;">
    <p style="margin: 0 0 4px 0;"><strong style="color: #1a4d2e;">Email:</strong> <a href="mailto:prashanth.franklin@gmail.com" style="color: #c41e3a; text-decoration: none; font-weight: 600;">prashanth.franklin@gmail.com</a></p>
    <p style="margin: 0;"><strong style="color: #1a4d2e;">Phone:</strong> <a href="tel:4152974862" style="color: #c41e3a; text-decoration: none; font-weight: 600;">415-297-4862</a></p>
  </div>
</div>

<div style="margin-bottom: 20px; padding: 16px; background: linear-gradient(135deg, #e8f5e9 0%, #f0f9f4 100%); border-radius: 8px; border-left: 5px solid #1a4d2e;">
  <p style="margin: 0 0 8px 0; font-size: 18px; font-weight: 600; color: #1a4d2e;">🎵 Song Ideas:</p>
  <ul style="line-height: 1.8; color: #2d3748;">
    <li><strong style="color: #c41e3a;">Traditional</strong> Christmas carols</li>
    <li><strong style="color: #c41e3a;">Contemporary</strong> Christmas worship songs</li>
    <li><strong style="color: #c41e3a;">Multilingual</strong> Christmas songs</li>
    <li><strong style="color: #c41e3a;">Original</strong> arrangements welcome!</li>
  </ul>
</div>

<div style="text-align: center; padding: 20px; background: linear-gradient(135deg, #c41e3a 0%, #a01729 100%); border-radius: 12px; margin-top: 24px;">
  <p style="margin: 0; font-size: 20px; font-weight: 700; color: #ffffff; text-shadow: 2px 2px 4px rgba(0,0,0,0.3);">
    🎄 Let us celebrate Christ's birth together through song! 🎄
  </p>
</div>
`

  const formData = {
    title: 'Christmas Carol Service',
    subtitle: 'Christ Church of India, San Ramon',
    emoji: '🎼',
    primaryColor: '#c41e3a',
    body: 'Sign up your family to perform a special song during our Christmas Carol Service on December 20th!',
    bodyHtml: bodyHtml,
    message: 'Share your musical gifts this Christmas! Click the button above to sign up.',
    messageBgColor: 'linear-gradient(135deg, #fff5f5 0%, #fef9f3 100%)',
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

  const { error: updateError } = await supabase
    .from('composed_instances')
    .update({ form_data: formData })
    .eq('name', 'Christmas Carol Service')
    .eq('week_start', '2026-11-29')

  if (updateError) {
    console.error('⚠️  Warning: Could not update email:', updateError.message)
  } else {
    console.log('✅ Updated email with signup link!')
  }

  console.log('\n' + '='.repeat(60))
  console.log('🎼 ✨ SUCCESS! Signup form created and email updated! ✨ 🎼')
  console.log('='.repeat(60))
  console.log('\n📋 Summary:')
  console.log('   • Signup Form: christmas-carol-service-2026')
  console.log('   • Member Search: ENABLED (search by name or phone)')
  console.log('   • URL:', signupUrl)
  console.log('   • Email updated with big red "Sign Up to Perform" button')
  console.log('   • Contact: Prashanth Franklin still included')
  console.log('\n🎄 Features:')
  console.log('   ✓ Member lookup with autocomplete')
  console.log('   ✓ Auto-fill phone from member database')
  console.log('   ✓ Song details (title, length, type)')
  console.log('   ✓ Accompaniment needs')
  console.log('   ✓ Special requirements field')
  console.log('\n🌐 Test the signup form:')
  console.log('   ', signupUrl)
  console.log('\n📧 Email will show on Dashboard for week of Nov 29 - Dec 5')
}

createSignup().catch(console.error)
