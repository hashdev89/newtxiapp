import type { ReactNode } from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import Link from 'next/link';

export default function NotFound(): ReactNode {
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
        <Typography variant="h1" component="div" sx={{ fontSize: '4rem', fontWeight: 'bold' }}>
          404
        </Typography>
        <Typography variant="h5">Page not found</Typography>
        <Typography color="textSecondary" sx={{ mb: 2 }}>
          The page you're looking for doesn't exist or has been moved.
        </Typography>
        <Button component={Link} href="/" variant="contained" size="large">
          Go back home
        </Button>
      </Box>
    </Container>
  );
}
