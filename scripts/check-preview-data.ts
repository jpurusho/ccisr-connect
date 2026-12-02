#!/usr/bin/env tsx
/**
 * Check what data the preview should be using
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

async function checkPreview() {
  console.log('🔍 Checking what should appear in preview...\n')

  const weekStart = '2026-11-30'

  // Get the draft
  const { data: draft } = await supabase
    .from('composed_instances')
    .select('*')
    .eq('week_start', weekStart)
    .single()

  if (!draft) {
    console.log('❌ No draft found for week', weekStart)
    console.log('\n💡 The dashboard might be showing event instance data instead')
    console.log('   because no composed_instances record exists.')
    return
  }

  console.log('✅ Draft exists:', draft.name)
  console.log('\n📋 Template Type:', draft.template_type)

  const formData = draft.form_data as any

  console.log('\n🎨 What SHOULD show in preview:')
  console.log('   • Title:', formData.title)
  console.log('   • Subtitle:', formData.subtitle)
  console.log('   • Emoji:', formData.emoji)
  console.log('   • Banner Image:', formData.bannerImageUrl ? '✅ YES' : '❌ NO')
  console.log('   • Body HTML:', formData.bodyHtml ? '✅ YES' : '❌ NO')
  console.log('   • Message:', formData.message ? '✅ YES' : '❌ NO')

  if (!formData.bannerImageUrl) {
    console.log('\n⚠️  WARNING: bannerImageUrl is missing!')
    console.log('   This is why you only see basic details.')
  }

  if (formData.bodyHtml) {
    const hasProgram = formData.bodyHtml.includes('Multilingual Songs')
    console.log('\n📝 Body HTML includes program:', hasProgram ? '✅ YES' : '❌ NO')
  }

  console.log('\n🖼️  Expected Banner URL:')
  console.log('   ', formData.bannerImageUrl || '(none)')

  console.log('\n💡 If preview shows only basic details:')
  console.log('   1. Hard refresh: Cmd+Shift+R (Mac) or Ctrl+Shift+R (Windows)')
  console.log('   2. Wait for Vercel deployment to complete')
  console.log('   3. Check that you\'re viewing the correct week (Nov 30 - Dec 6)')
}

checkPreview().catch(console.error)
