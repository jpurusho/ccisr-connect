#!/usr/bin/env tsx
/**
 * Update Christmas event description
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

async function updateDescription() {
  console.log('📝 Updating Christmas event description...\n')

  const newDescription = 'Christmas celebration with worship, cultural performances, children\'s musical, and dinner'

  // Find the event
  const { data: eventType } = await supabase
    .from('event_types')
    .select('id')
    .eq('name', 'Christmas Celebration')
    .single()

  if (!eventType) {
    console.error('❌ Event type not found')
    process.exit(1)
  }

  const { data: event } = await supabase
    .from('events')
    .select('id')
    .eq('event_type_id', eventType.id)
    .single()

  if (!event) {
    console.error('❌ Event not found')
    process.exit(1)
  }

  // Update event description
  const { error: eventError } = await supabase
    .from('events')
    .update({
      description: newDescription
    })
    .eq('id', event.id)

  if (eventError) {
    console.error('❌ Failed to update event:', eventError.message)
    process.exit(1)
  }

  console.log('✅ Updated event description')
  console.log('\n📋 New description:')
  console.log('   "' + newDescription + '"')

  console.log('\n💡 This will appear in:')
  console.log('   • Email preview under "TOPIC"')
  console.log('   • Event details on calendar')
  console.log('   • Dashboard preview')

  console.log('\n🎄 Done! Refresh the dashboard to see the change.')
}

updateDescription().catch(console.error)
