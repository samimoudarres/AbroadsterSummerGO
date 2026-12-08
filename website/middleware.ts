import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(
    'x-admin-route',
    path.startsWith('/admin') ? '1' : '0',
  );
  // Bare invite landing — no marketing chrome (opens app / App Store).
  requestHeaders.set(
    'x-invite-route',
    path === '/invite' || path.startsWith('/invite/') || path === '/invite.html'
      ? '1'
      : '0',
  );

  // Legacy static path → Next invite route (keeps ?t= token).
  if (path === '/invite.html') {
    const url = request.nextUrl.clone();
    url.pathname = '/invite';
    return NextResponse.redirect(url, 308);
  }

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
