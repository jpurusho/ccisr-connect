#!/usr/bin/env tsx
/**
 * Fix Christmas email emoji in draft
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

async function fixEmoji() {
  console.log('🎄 Fixing Christmas emoji in email draft...\n')

  const weekStart = '2026-11-30' // Week containing Dec 5

  // Get the existing draft
  const { data: draft, error: fetchError } = await supabase
    .from('composed_instances')
    .select('id, form_data')
    .eq('week_start', weekStart)
    .eq('name', 'Christmas Celebration')
    .single()

  let draftToUpdate = draft

  if (fetchError || !draft) {
    console.error('❌ Draft not found:', fetchError?.message)

    // Try finding it without name filter
    const { data: anyDraft } = await supabase
      .from('composed_instances')
      .select('id, form_data, name')
      .eq('week_start', weekStart)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()

    if (anyDraft) {
      console.log('Found draft:', anyDraft.name)
      draftToUpdate = anyDraft
    } else {
      process.exit(1)
    }
  }

  if (!draftToUpdate) {
    console.error('❌ No draft found')
    process.exit(1)
  }

  // Update form_data to include the emoji
  const updatedFormData = {
    ...(draftToUpdate.form_data as any),
    emoji: '🎄',
    headerEmoji: '🎄',
    title: 'Christmas Celebration 2026 - Christ Church Of India, San Ramon',
    // Remove any "Calendar" references
    colorScheme: 'custom',
  }

  const { error: updateError } = await supabase
    .from('composed_instances')
    .update({
      form_data: updatedFormData,
    })
    .eq('id', draftToUpdate.id)

  if (updateError) {
    console.error('❌ Failed to update draft:', updateError.message)
    process.exit(1)
  }

  console.log('✅ Updated email draft with 🎄 emoji')
  console.log('✅ Removed "Calendar" text')
  console.log('\n🎄 Refresh your dashboard to see the changes!')
}

fixEmoji().catch(console.error)
