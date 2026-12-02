#!/usr/bin/env tsx
/**
 * Test Christmas preview HTML generation
 */

import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import { buildCustomCard, buildStyleContext } from '../src/lib/email/card-builder'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
})

async function testPreview() {
  console.log('🔍 Testing Christmas preview generation...\n')

  const weekStart = '2026-11-30'

  const { data: draft } = await supabase
    .from('composed_instances')
    .select('form_data')
    .eq('week_start', weekStart)
    .single()

  if (!draft) {
    console.log('❌ No draft found')
    return
  }

  const formData = draft.form_data as any

  console.log('📋 Form Data:')
  console.log('   • title:', formData.title)
  console.log('   • bannerImageUrl:', formData.bannerImageUrl ? 'YES ✅' : 'NO ❌')
  console.log('   • emoji:', formData.emoji)

  const style = buildStyleContext({
    headerColor: formData.primaryColor,
  })

  const html = buildCustomCard({
    title: formData.title || "Announcement",
    subtitle: formData.subtitle || undefined,
    emoji: formData.emoji || undefined,
    bannerImageUrl: formData.bannerImageUrl || undefined,
    bodyHtml: formData.bodyHtml || "",
    message: formData.message || undefined,
    messageBgColor: formData.messageBgColor || undefined,
    primaryColor: formData.primaryColor || undefined,
    footerVerse: formData.footerVerse || undefined,
    footerVerseBgColor: formData.footerBgColor || undefined,
    headerTitle: formData.headerTitle || undefined,
    headerSubtitle: formData.headerSubtitle || undefined,
    headerEmoji: formData.headerEmoji || undefined,
  }, style)

  console.log('\n🎨 Generated HTML Preview:')
  console.log('='.repeat(60))

  // Check if banner image is in the HTML
  if (html.includes('bannerImageUrl') || html.includes(formData.bannerImageUrl)) {
    console.log('✅ Banner image URL found in HTML!')
  } else {
    console.log('❌ Banner image URL NOT found in HTML!')
  }

  // Show first 500 chars
  console.log('\nFirst 500 chars of HTML:')
  console.log(html.substring(0, 500))
  console.log('...')

  // Check for image tag
  const imgMatch = html.match(/<img[^>]*src="([^"]*)"/)
  if (imgMatch) {
    console.log('\n✅ Image tag found!')
    console.log('   src:', imgMatch[1])
  } else {
    console.log('\n❌ No <img> tag found in HTML')
  }

  // Save to file for inspection
  const fs = require('fs')
  fs.writeFileSync('/tmp/christmas-preview.html', html)
  console.log('\n📄 Full HTML saved to: /tmp/christmas-preview.html')
}

testPreview().catch(console.error)
