'use client';

import * as React from 'react';
import NextLink from 'next/link';

/**
 * Next `Link` as a MUI-compatible `component` (avoids @types/react duplicate-package overload errors).
 */
export const NextLinkMui = React.forwardRef<
  HTMLAnchorElement,
  React.ComponentPropsWithoutRef<typeof NextLink>
>(function NextLinkMui(props, ref) {
  return <NextLink ref={ref} {...props} />;
});
