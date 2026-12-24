import { NextRequest, NextResponse } from 'next/server';
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV !== 'production';
  const csp = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}; style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'${dev ? ' ws: wss:' : ''}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
  const headers = new Headers(request.headers); headers.set('x-nonce',nonce);headers.set('Content-Security-Policy',csp);
  let response: NextResponse;
  if (request.nextUrl.pathname.startsWith('/api/') && !['GET','HEAD','OPTIONS'].includes(request.method) && (request.headers.get('X-Folio-Action') !== '1' || request.headers.get('origin') !== (process.env.FOLIO_ORIGIN || new URL(request.nextUrl.protocol + "//" + (request.headers.get("host") || request.nextUrl.host)).origin) || request.headers.get('sec-fetch-site') === 'cross-site')) {
    response = NextResponse.json({error:'Submit this action from Folio.'},{status:403});
  } else response = NextResponse.next({request:{headers}});
  response.headers.set('Content-Security-Policy',csp);
  response.headers.set('Referrer-Policy','no-referrer');response.headers.set('X-Content-Type-Options','nosniff');response.headers.set('X-Frame-Options','DENY');response.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if (!dev) response.headers.set('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  response.headers.set('Cache-Control','no-store');return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
