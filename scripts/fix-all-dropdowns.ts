#!/usr/bin/env tsx
/**
 * Fix all dropdown text - shorten labels for song length and song type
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

async function fixAllDropdowns() {
  console.log('🔧 Fixing all dropdown text...\n')

  // Fetch current form
  const { data: form, error: fetchError } = await supabase
    .from('signup_forms')
    .select('fields')
    .eq('slug', 'christmas-carol-service-2026')
    .single()

  if (fetchError || !form) {
    console.error('❌ Failed to fetch form:', fetchError?.message)
    process.exit(1)
  }

  const fields = form.fields as any[]

  // Update all dropdown fields with shorter labels
  const updatedFields = fields.map(field => {
    if (field.id === 'song_length') {
      return {
        ...field,
        options: [
          { value: '2-3 min', label: '2-3 min ⭐' },
          { value: '3-4 min', label: '3-4 min' },
          { value: '4-5 min', label: '4-5 min' },
          { value: '5+ min', label: '5+ min' },
        ],
      }
    }
    if (field.id === 'song_type') {
      return {
        ...field,
        options: [
          { value: 'traditional', label: 'Traditional' },
          { value: 'contemporary', label: 'Contemporary' },
          { value: 'multilingual', label: 'Multilingual' },
          { value: 'original', label: 'Original' },
        ],
      }
    }
    return field
  })

  const { error: updateError } = await supabase
    .from('signup_forms')
    .update({ fields: updatedFields })
    .eq('slug', 'christmas-carol-service-2026')

  if (updateError) {
    console.error('❌ Failed to update fields:', updateError.message)
    process.exit(1)
  }

  console.log('✅ All dropdown labels shortened!')
  console.log('\n📋 Song Length options:')
  console.log('   • 2-3 min ⭐')
  console.log('   • 3-4 min')
  console.log('   • 4-5 min')
  console.log('   • 5+ min')
  console.log('\n📋 Song Type options:')
  console.log('   • Traditional')
  console.log('   • Contemporary')
  console.log('   • Multilingual')
  console.log('   • Original')
  console.log('\n🌐 Test the updated form:')
  console.log('   https://ccisr-connect.vercel.app/signup/christmas-carol-service-2026')
}

fixAllDropdowns().catch(console.error)
