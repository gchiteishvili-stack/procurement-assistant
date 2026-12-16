import { NextResponse, type NextRequest } from "next/server";

// სწრაფი შემოწმება: ქუქის გარეშე /app-ზე შესვლა გადამისამართდება /login-ზე.
// ნამდვილი სესიის შემოწმება ხდება სერვერზე (getCurrentUser).
export function proxy(request: NextRequest) {
  if (!request.cookies.has("pa_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*"] };
