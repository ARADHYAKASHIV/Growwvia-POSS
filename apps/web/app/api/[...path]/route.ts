import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function proxy(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const baseUrl = (process.env.BACKEND_INTERNAL_URL || 'http://localhost:4000').replace(/\/$/, '');
  const targetUrl = `${baseUrl}/${path.join('/')}${req.nextUrl.search}`;

  const headers = new Headers();
  for (const key of ['cookie', 'content-type', 'authorization', 'accept']) {
    const val = req.headers.get(key);
    if (val) headers.set(key, val);
  }

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  const body = hasBody ? await req.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
      redirect: 'manual',
    });
  } catch (err) {
    console.error('[API Proxy Error]', targetUrl, err);
    return NextResponse.json({ message: 'Backend service unavailable' }, { status: 502 });
  }

  const resHeaders = new Headers();
  const contentType = upstream.headers.get('content-type');
  if (contentType) resHeaders.set('content-type', contentType);

  const setCookies =
    typeof upstream.headers.getSetCookie === 'function'
      ? upstream.headers.getSetCookie()
      : [];
  for (const c of setCookies) {
    resHeaders.append('set-cookie', c);
  }
  if (setCookies.length === 0) {
    const singleCookie = upstream.headers.get('set-cookie');
    if (singleCookie) resHeaders.append('set-cookie', singleCookie);
  }

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
export const HEAD = proxy;
