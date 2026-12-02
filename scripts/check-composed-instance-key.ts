#!/usr/bin/env tsx
/**
 * Check composed_instance key matching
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

async function check() {
  console.log('🔍 Checking composed_instance matching...\n')

  // Get Christmas template
  const { data: template } = await supabase
    .from('email_templates')
    .select('id, name')
    .ilike('name', '%Christmas%')
    .single()

  if (!template) {
    console.log('❌ No template found')
    return
  }

  console.log('📋 Template ID:', template.id)
  console.log('📋 Template Name:', template.name)

  // Check for composed_instance with different key formats
  const weekStart = '2026-11-30'

  console.log('\n🔍 Looking for composed_instances with week_start:', weekStart)

  // Try different formats
  const formats = [
    `custom:${template.id}`,
    template.id,
    'Christmas Celebration',
  ]

  for (const key of formats) {
    console.log(`\n  Trying key: "${key}"`)

    // Try matching by name
    const { data: byName } = await supabase
      .from('composed_instances')
      .select('*')
      .eq('week_start', weekStart)
      .eq('name', key)
      .maybeSingle()

    if (byName) {
      console.log('    ✅ Found by name!')
      console.log('       ID:', byName.id)
      console.log('       template_type:', byName.template_type)
      const fd = byName.form_data as any
      console.log('       Has bannerImageUrl:', !!fd?.bannerImageUrl)
      if (fd?.bannerImageUrl) {
        console.log('       bannerImageUrl:', fd.bannerImageUrl)
      }
    }

    // Try matching by template_type
    const { data: byType } = await supabase
      .from('composed_instances')
      .select('*')
      .eq('week_start', weekStart)
      .eq('template_type', key)
      .maybeSingle()

    if (byType) {
      console.log('    ✅ Found by template_type!')
      console.log('       ID:', byType.id)
      console.log('       name:', byType.name)
      const fd = byType.form_data as any
      console.log('       Has bannerImageUrl:', !!fd?.bannerImageUrl)
      if (fd?.bannerImageUrl) {
        console.log('       bannerImageUrl:', fd.bannerImageUrl)
      }
    }
  }

  // List ALL composed_instances for this week
  console.log('\n📋 ALL composed_instances for this week:')
  const { data: all } = await supabase
    .from('composed_instances')
    .select('id, name, template_type')
    .eq('week_start', weekStart)

  if (all && all.length > 0) {
    for (const ci of all) {
      console.log(`   • ${ci.template_type} / ${ci.name} (${ci.id})`)
    }
  } else {
    console.log('   (none)')
  }

  console.log('\n💡 Dashboard looks for composed_instances using:')
  console.log('   composedMap[`custom:${template.id}`]')
  console.log('   Expected key:', `custom:${template.id}`)
}

check().catch(console.error)
