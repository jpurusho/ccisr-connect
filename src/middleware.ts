import { type NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import { ensureCsrfToken } from '@/lib/csrf'

// Trailing slashes matter: '/signup/' is the public form, '/signups' is the admin page
const PUBLIC_ROUTES = ['/login', '/unauthorized', '/api/auth/callback', '/api/dispatch/cron', '/signup/', '/api/signup/']

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Check if this is a server-to-server call (cron/scheduled sends)
  const serverSecret = request.headers.get("x-server-secret")
  const isServerCall = serverSecret && serverSecret === process.env.CRON_SECRET

  // Server-to-server calls bypass all middleware checks
  if (isServerCall) {
    return NextResponse.next()
  }

  // Allow public routes through without auth check
  if (PUBLIC_ROUTES.some((route) => pathname.startsWith(route))) {
    return NextResponse.next()
  }

  // If Supabase is not configured, redirect to login (allows local preview)
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    return NextResponse.redirect(loginUrl)
  }

  const { supabaseResponse, user } = await updateSession(request)

  // If no authenticated user, redirect to login
  if (!user) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('redirectTo', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Generate CSRF token for authenticated sessions
  const { response } = await ensureCsrfToken(request, supabaseResponse)
  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder assets (images, etc.)
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
