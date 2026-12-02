#!/usr/bin/env tsx
/**
 * Check Christmas email data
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

async function checkData() {
  console.log('🔍 Checking Christmas email data...\n')

  const weekStart = '2026-11-30'

  // Check composed instance
  const { data: draft } = await supabase
    .from('composed_instances')
    .select('*')
    .eq('week_start', weekStart)
    .single()

  if (draft) {
    console.log('📧 Draft found:')
    console.log('   ID:', draft.id)
    console.log('   Name:', draft.name)
    console.log('   Template Type:', draft.template_type)
    console.log('\n📋 Form Data:')
    console.log(JSON.stringify(draft.form_data, null, 2))

    const formData = draft.form_data as any
    if (formData?.bannerImageUrl) {
      console.log('\n✅ Banner image URL found:', formData.bannerImageUrl)
    } else {
      console.log('\n❌ No bannerImageUrl in form_data!')
    }
  } else {
    console.log('❌ No draft found for week', weekStart)
  }

  // Check email template
  const { data: template } = await supabase
    .from('email_templates')
    .select('*')
    .eq('name', 'Christmas Celebration - Christ Church Of India, San Ramon')
    .single()

  if (template) {
    console.log('\n📄 Template found:')
    console.log('   ID:', template.id)
    console.log('   Header Image URL:', template.header_image_url)
  }

  console.log('\n🎄 Image URL should be:')
  console.log('https://jllqfhwuwoeuavaeoiie.supabase.co/storage/v1/object/public/card-images/flyers/christmas-celebration-2026.png')
}

checkData().catch(console.error)
