#!/usr/bin/env tsx
/**
 * Enable showing responses on Christmas Carol Service signup form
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

async function enableResponses() {
  console.log('👥 Enabling response visibility on signup form...\n')

  const { error } = await supabase
    .from('signup_forms')
    .update({ show_responses: true })
    .eq('slug', 'christmas-carol-service-2026')

  if (error) {
    console.error('❌ Failed to update:', error.message)
    process.exit(1)
  }

  console.log('✅ Response visibility enabled!')
  console.log('\n📋 Visitors can now see:')
  console.log('   • Who has signed up')
  console.log('   • What songs they will perform')
  console.log('   • Number of performers per family')
  console.log('\n🌐 Test the form:')
  console.log('   https://ccisr-connect.vercel.app/signup/christmas-carol-service-2026')
}

enableResponses().catch(console.error)
