import { NextResponse, type NextRequest } from 'next/server'

/** Transmet le chemin demandé au rendu serveur (choix de la langue et du sens d'écriture dès le premier affichage). */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set('x-r6-path', request.nextUrl.pathname)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|images|favicon|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)'],
}
