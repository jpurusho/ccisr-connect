#!/usr/bin/env tsx
/**
 * Fix accompaniment dropdown text - shorten labels so they fit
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

async function fixDropdown() {
  console.log('🔧 Fixing accompaniment dropdown text...\n')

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

  // Update accompaniment field with shorter labels
  const updatedFields = fields.map(field => {
    if (field.id === 'accompaniment') {
      return {
        ...field,
        options: [
          { value: 'acappella', label: 'A cappella' },
          { value: 'track', label: 'Pre-recorded track' },
          { value: 'piano', label: 'Piano' },
          { value: 'guitar', label: 'Guitar' },
          { value: 'own', label: 'Own accompaniment' },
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

  console.log('✅ Dropdown labels shortened!')
  console.log('\n📋 Updated options:')
  console.log('   • A cappella')
  console.log('   • Pre-recorded track')
  console.log('   • Piano')
  console.log('   • Guitar')
  console.log('   • Own accompaniment')
  console.log('\n🌐 Test the updated form:')
  console.log('   https://ccisr-connect.vercel.app/signup/christmas-carol-service-2026')
}

fixDropdown().catch(console.error)
