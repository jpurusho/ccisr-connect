#!/usr/bin/env tsx
/**
 * Update Christmas Carol Service signup form theme for better readability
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

async function updateTheme() {
  console.log('🎨 Updating Christmas Carol Service theme for better readability...\n')

  // Use Christmas green with cream/gold accents for better contrast
  const updatedTheme = {
    primaryColor: '#1a4d2e',  // Deep Christmas green instead of red
    headerGradient: 'linear-gradient(135deg, #1a4d2e 0%, #165a2f 100%)',
    headerStyle: 'band' as const,
    fontFamily: 'sans-serif',
    emoji: '🎼',
    headerTitle: 'Christmas Carol Service',
    headerSubtitle: 'Christ Church of India, San Ramon',
    eventDateText: 'December 20th, 2026 • Sign Up to Perform',
    verse: 'Make a joyful noise to the Lord, all the earth; break forth into joyous song and sing praises!',
    verseRef: 'Psalm 98:4',
    verseBgColor: '#1a4d2e',  // Green footer
    verseTextColor: '#ffffff',
    bodyTextColor: '#2d3748',  // Dark gray for body text (better readability)
  }

  const { error: updateError } = await supabase
    .from('signup_forms')
    .update({ theme: updatedTheme })
    .eq('slug', 'christmas-carol-service-2026')

  if (updateError) {
    console.error('❌ Failed to update theme:', updateError.message)
    process.exit(1)
  }

  console.log('✅ Theme updated successfully!')
  console.log('\n📋 New Colors:')
  console.log('   • Primary: Deep Christmas Green (#1a4d2e)')
  console.log('   • Text: Dark Gray (#2d3748) - better contrast')
  console.log('   • Footer: Green with white text')
  console.log('\n🌐 Test the updated form:')
  console.log('   https://ccisr-connect.vercel.app/signup/christmas-carol-service-2026')
}

updateTheme().catch(console.error)
