#!/usr/bin/env tsx
/**
 * Update Christmas event title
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

async function updateTitle() {
  console.log('🔄 Updating Christmas event...\n')

  // Find the event
  const { data: event } = await supabase
    .from('events')
    .select('id, event_type_id')
    .eq('title', 'Christmas Celebration 2026')
    .single()

  if (!event) {
    console.error('❌ Event not found')
    process.exit(1)
  }

  // Update event title
  const { error: eventError } = await supabase
    .from('events')
    .update({
      title: 'Christmas Celebration 2026 - Christ Church Of India, San Ramon'
    })
    .eq('id', event.id)

  if (eventError) {
    console.error('❌ Failed to update event:', eventError.message)
    process.exit(1)
  }

  console.log('✅ Updated event title')

  // Update event type icon to remove Gift
  const { error: typeError } = await supabase
    .from('event_types')
    .update({
      icon: 'Calendar' // or null to remove icon
    })
    .eq('id', event.event_type_id)

  if (typeError) {
    console.error('⚠️  Warning: Could not update icon:', typeError.message)
  } else {
    console.log('✅ Updated event type icon')
  }

  // Update email template name
  const { error: templateError } = await supabase
    .from('email_templates')
    .update({
      name: 'Christmas Celebration - Christ Church Of India, San Ramon'
    })
    .eq('event_type_id', event.event_type_id)

  if (templateError) {
    console.error('⚠️  Warning: Could not update template:', templateError.message)
  } else {
    console.log('✅ Updated template name')
  }

  console.log('\n✨ Done! Changes applied.')
}

updateTitle().catch(console.error)
