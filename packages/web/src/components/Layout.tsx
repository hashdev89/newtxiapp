'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NextLinkMui } from '@/components/NextLinkMui';
import {
  AppBar,
  Box,
  Button,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';

const glassAppBarSx = {
  backdropFilter: 'blur(18px) saturate(160%)',
  WebkitBackdropFilter: 'blur(18px) saturate(160%)',
  backgroundColor: 'rgba(10, 10, 11, 0.72)',
  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
  boxShadow: 'none',
} as const;

const DRAWER_WIDTH = 280;

const navLinks = [
  { to: '/', label: 'Home' },
  { to: '/book', label: 'Book' },
  { to: '/track', label: 'Track ride' },
  { to: '/rider', label: 'Rider' },
  { to: '/dashboard', label: 'Dashboard' },
] as const;

export default function Layout({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  const closeDrawer = () => setDrawerOpen(false);

  const drawer = (
    <Box
      sx={{ width: DRAWER_WIDTH, pt: 2, pb: 'max(16px, env(safe-area-inset-bottom))' }}
      role="presentation"
    >
      <Typography sx={{ px: 2, pb: 1, fontWeight: 800, fontSize: '1.1rem' }}>Menu</Typography>
      <Divider />
      <List dense disablePadding sx={{ py: 1 }}>
        {navLinks.map(({ to, label }) => (
          <ListItemButton
            key={to}
            component={NextLinkMui}
            href={to}
            selected={pathname === to}
            onClick={closeDrawer}
            sx={{
              py: 1.5,
              minHeight: 48,
              '&.Mui-selected': { bgcolor: 'action.selected' },
            }}
          >
            <ListItemText primary={label} primaryTypographyProps={{ fontWeight: 600 }} />
          </ListItemButton>
        ))}
      </List>
      <Divider sx={{ my: 1 }} />
      <Box sx={{ px: 2 }}>
        <Button
          component={NextLinkMui}
          href="/book"
          variant="contained"
          fullWidth
          size="large"
          onClick={closeDrawer}
          sx={{ py: 1.25 }}
        >
          Book now
        </Button>
      </Box>
    </Box>
  );

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        bgcolor: 'background.default',
        pb: 'env(safe-area-inset-bottom)',
      }}
    >
      <AppBar position="sticky" color="transparent" elevation={0} sx={glassAppBarSx}>
        <Toolbar
          sx={{
            gap: 1,
            minHeight: { xs: 56, sm: 64 },
            px: { xs: 1.5, sm: 2 },
          }}
        >
          {isMobile ? (
            <IconButton
              color="inherit"
              edge="start"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
              sx={{ minWidth: 44, minHeight: 44 }}
            >
              <MenuIcon />
            </IconButton>
          ) : null}
          <Link
            href="/"
            style={{
              textDecoration: 'none',
              color: 'inherit',
              flexGrow: isMobile ? 1 : 0,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Typography
              component="span"
              variant="h6"
              sx={{
                color: 'text.primary',
                fontWeight: 800,
                fontSize: { xs: '1.05rem', sm: '1.25rem' },
              }}
            >
              TaxiGo
            </Typography>
          </Link>
          {!isMobile ? (
            <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ ml: 2, flex: 1 }}>
              {navLinks.map(({ to, label }) => (
                <Button key={to} component={NextLinkMui} href={to} color="inherit" size="medium" sx={{ minHeight: 40 }}>
                  {label}
                </Button>
              ))}
            </Stack>
          ) : null}
          {!isMobile ? (
            <Button component={NextLinkMui} href="/book" variant="contained" sx={{ minHeight: 40 }}>
              Book now
            </Button>
          ) : (
            <Button
              component={NextLinkMui}
              href="/book"
              variant="contained"
              size="small"
              sx={{ minHeight: 40, px: 2 }}
              onClick={closeDrawer}
            >
              Book
            </Button>
          )}
        </Toolbar>
      </AppBar>

      <Drawer anchor="left" open={drawerOpen} onClose={closeDrawer} ModalProps={{ keepMounted: true }}>
        {drawer}
      </Drawer>

      <Container
        maxWidth="lg"
        sx={{
          py: { xs: 2, sm: 3, md: 4 },
          px: { xs: 2, sm: 3 },
        }}
      >
        {children}
      </Container>

      <Box
        component="footer"
        sx={{
          borderTop: '1px solid',
          borderColor: 'divider',
          py: { xs: 2, sm: 2 },
          px: 2,
          textAlign: 'center',
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ fontSize: { xs: '0.8rem', sm: '0.875rem' } }}>
          {new Date().getFullYear()} TaxiGo. Your ride, your way.
        </Typography>
      </Box>
    </Box>
  );
}
