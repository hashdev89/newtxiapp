'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): ReactNode {
  useEffect(() => {
    console.error('Error caught by error boundary:', error);
  }, [error]);

  return (
    <Container maxWidth="sm">
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
          gap: 3,
          textAlign: 'center',
        }}
      >
        <Typography variant="h1" component="div" sx={{ fontSize: '3rem', fontWeight: 'bold' }}>
          Oops!
        </Typography>
        <Typography variant="h5">Something went wrong</Typography>
        <Typography color="textSecondary" sx={{ mb: 2 }}>
          We encountered an unexpected error. Please try again.
        </Typography>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button onClick={reset} variant="contained" size="large">
            Try again
          </Button>
          <Button component={Link} href="/" variant="outlined" size="large">
            Go home
          </Button>
        </Box>
      </Box>
    </Container>
  );
}
