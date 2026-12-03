#!/usr/bin/env tsx
/**
 * Fix phone field type from 'tel' to 'phone'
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

async function fixFieldType() {
  console.log('🔧 Fixing phone field type...\n')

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

  // Update phone field type from 'tel' to 'phone'
  const updatedFields = fields.map(field => {
    if (field.id === 'phone' && field.type === 'tel') {
      console.log('  Changing phone field type: tel → phone')
      return {
        ...field,
        type: 'phone'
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

  console.log('✅ Phone field type fixed!')
  console.log('\n🌐 Form updated successfully')
}

fixFieldType().catch(console.error)
