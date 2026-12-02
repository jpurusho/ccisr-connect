#!/usr/bin/env tsx
/**
 * Check Christmas event comm_type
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

async function checkCommType() {
  console.log('🔍 Checking Christmas event comm_type...\n')

  const { data: eventType } = await supabase
    .from('event_types')
    .select('id, name, comm_type')
    .eq('name', 'Christmas Celebration')
    .single()

  if (!eventType) {
    console.log('❌ Event type not found')
    return
  }

  console.log('📋 Event Type:', eventType.name)
  console.log('🏷️  Comm Type:', eventType.comm_type || '(null)')

  console.log('\n💡 Card Type Logic:')
  console.log('   • comm_type = "custom" → Uses buildCustomCard (SHOWS BANNER)')
  console.log('   • comm_type = null/other → Uses buildGenericEventCard (NO BANNER)')

  if (eventType.comm_type === 'custom') {
    console.log('\n✅ CORRECT: Should show banner image')
  } else {
    console.log('\n⚠️  PROBLEM: This is why banner image is NOT showing!')
    console.log('   Current comm_type:', eventType.comm_type || '(null)')
    console.log('   Should be: "custom"')
  }

  // Check if there's a composed_instance
  const { data: draft } = await supabase
    .from('composed_instances')
    .select('template_type')
    .eq('week_start', '2026-11-30')
    .single()

  if (draft) {
    console.log('\n📧 Draft template_type:', draft.template_type)
  }
}

checkCommType().catch(console.error)
