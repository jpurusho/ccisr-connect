#!/usr/bin/env tsx
/**
 * Fix Christmas Carol Service date error: Saturday → Sunday
 * December 20, 2026 is Sunday, not Saturday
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

async function fixCarolDate() {
  console.log('🔧 Fixing Christmas Carol Service date error...\n')

  // Step 1: Fix email_templates table
  console.log('📧 Step 1: Fixing email_templates...')

  const { data: templates, error: fetchError } = await supabase
    .from('email_templates')
    .select('id, name, body_template')
    .ilike('name', '%carol%')

  if (fetchError) {
    console.error('❌ Error fetching templates:', fetchError.message)
    process.exit(1)
  }

  if (!templates || templates.length === 0) {
    console.log('⚠️  No carol templates found')
  } else {
    for (const template of templates) {
      const bodyTemplate = template.body_template as string
      const updatedBody = bodyTemplate.replace(
        /Saturday, December 20th, 2026/g,
        'Sunday, December 20th, 2026'
      )

      if (bodyTemplate !== updatedBody) {
        const { error: updateError } = await supabase
          .from('email_templates')
          .update({ body_template: updatedBody })
          .eq('id', template.id)

        if (updateError) {
          console.error(`❌ Error updating template ${template.id}:`, updateError.message)
        } else {
          console.log(`✅ Fixed template: ${template.name} (ID: ${template.id})`)
        }
      } else {
        console.log(`ℹ️  Template ${template.name} already correct`)
      }
    }
  }

  // Step 2: Fix composed_instances table
  console.log('\n📋 Step 2: Fixing composed_instances...')

  const { data: instances, error: fetchInstancesError } = await supabase
    .from('composed_instances')
    .select('id, name, form_data')
    .ilike('name', '%carol%')

  if (fetchInstancesError) {
    console.error('❌ Error fetching instances:', fetchInstancesError.message)
    process.exit(1)
  }

  if (!instances || instances.length === 0) {
    console.log('⚠️  No carol instances found')
  } else {
    for (const instance of instances) {
      const formData = instance.form_data as any
      const bodyHtml = formData?.bodyHtml || ''

      if (bodyHtml.includes('Saturday, December 20th, 2026')) {
        const updatedBodyHtml = bodyHtml.replace(
          /Saturday, December 20th, 2026/g,
          'Sunday, December 20th, 2026'
        )

        const updatedFormData = {
          ...formData,
          bodyHtml: updatedBodyHtml
        }

        const { error: updateError } = await supabase
          .from('composed_instances')
          .update({ form_data: updatedFormData })
          .eq('id', instance.id)

        if (updateError) {
          console.error(`❌ Error updating instance ${instance.id}:`, updateError.message)
        } else {
          console.log(`✅ Fixed instance: ${instance.name} (ID: ${instance.id})`)
        }
      } else {
        console.log(`ℹ️  Instance ${instance.name} already correct or no bodyHtml`)
      }
    }
  }

  console.log('\n' + '='.repeat(60))
  console.log('✅ Date fix complete! Saturday → Sunday')
  console.log('='.repeat(60))
}

fixCarolDate().catch(console.error)
