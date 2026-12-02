#!/usr/bin/env tsx
/**
 * Upload Christmas flyer to Supabase Storage
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve } from 'path'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing Supabase environment variables')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

async function uploadChristmasFlyer() {
  try {
    const imagePath = resolve(__dirname, '../public/christmas-celebration-2026.png')
    const imageBuffer = readFileSync(imagePath)

    const storagePath = `flyers/christmas-celebration-2026-${Date.now()}.png`

    console.log('📤 Uploading to Supabase Storage...')
    const { error: uploadError } = await supabase.storage
      .from('card-images')
      .upload(storagePath, imageBuffer, {
        contentType: 'image/png',
        upsert: true,
      })

    if (uploadError) {
      console.error('❌ Upload failed:', uploadError.message)
      process.exit(1)
    }

    const { data: urlData } = supabase.storage
      .from('card-images')
      .getPublicUrl(storagePath)

    console.log('✅ Upload successful!')
    console.log('📋 Public URL:', urlData.publicUrl)
    console.log('\nUse this URL in your email template as the bannerImageUrl')

  } catch (err) {
    console.error('❌ Error:', err)
    process.exit(1)
  }
}

uploadChristmasFlyer()
