/**
 * Platform detection used by features that exist only on the desktop for now.
 *
 * Screen capture (`getDisplayMedia`) is not available in Android browsers, and a
 * phone cannot share the system audio reliably. Until there is a native module,
 * the button is hidden on mobile instead of failing when pressed.
 */
interface NavigatorLike {
  userAgent?: string;
  maxTouchPoints?: number;
  userAgentData?: { mobile?: boolean };
}

export function dispositivoMovel(
  nav: NavigatorLike = navigator as unknown as NavigatorLike,
): boolean {
  const agent = nav.userAgent ?? "";
  if (/android|iphone|ipad|ipod|mobile|iemobile|opera mini/i.test(agent))
    return true;
  if (typeof nav.userAgentData?.mobile === "boolean")
    return nav.userAgentData.mobile;
  // iPadOS 13+ uses the desktop Safari user agent, but keeps touch.
  return /macintosh|mac os x/i.test(agent) && (nav.maxTouchPoints ?? 0) > 1;
}
