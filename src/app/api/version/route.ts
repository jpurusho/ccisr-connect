import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const version = process.env.NEXT_PUBLIC_APP_VERSION || 'unknown'
  const buildTime = new Date().toISOString()

  return NextResponse.json({
    version,
    buildTime,
    bannerFixIncluded: true,
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.substring(0, 7) || 'local',
  })
}
