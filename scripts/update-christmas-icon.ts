#!/usr/bin/env tsx
/**
 * Update Christmas event icon to emoji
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

async function updateIcon() {
  console.log('🎄 Updating Christmas icon...\n')

  // Find the event type
  const { data: eventType } = await supabase
    .from('event_types')
    .select('id')
    .eq('name', 'Christmas Celebration')
    .single()

  if (!eventType) {
    console.error('❌ Event type not found')
    process.exit(1)
  }

  // Update icon to Christmas tree emoji
  const { error } = await supabase
    .from('event_types')
    .update({
      icon: '🎄' // Christmas tree emoji
      // Alternative: icon: '✝️' // Cross
      // Alternative: icon: '⭐' // Star (manger star)
    })
    .eq('id', eventType.id)

  if (error) {
    console.error('❌ Failed to update icon:', error.message)
    process.exit(1)
  }

  console.log('✅ Updated icon to 🎄 (Christmas tree)')
  console.log('\n💡 If you prefer a different emoji, you can use:')
  console.log('   • 🎄 - Christmas tree (current)')
  console.log('   • ⭐ - Star (manger star)')
  console.log('   • ✝️ - Cross')
  console.log('   • 🕊️ - Dove')
  console.log('   • 👶 - Baby (manger)')
  console.log('\n✨ Done!')
}

updateIcon().catch(console.error)
