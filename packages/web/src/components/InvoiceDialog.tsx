'use client';

import { Dialog, DialogContent, DialogTitle, IconButton, Stack, useMediaQuery, useTheme } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import type { Ride } from '@taxi/shared';
import TripInvoice, { type TripInvoiceAudience } from './TripInvoice';

type Props = {
  ride: Ride | null;
  open: boolean;
  onClose: () => void;
  audience?: TripInvoiceAudience;
};

export default function InvoiceDialog({ ride, open, onClose, audience = 'customer' }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));

  return (
    <Dialog
      open={open && ride != null}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      fullScreen={fullScreen}
      scroll="body"
    >
      <DialogTitle component="div">
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
          <span>Invoice</span>
          <IconButton type="button" aria-label="Close" onClick={onClose} size="small">
            <CloseIcon />
          </IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        {ride ? <TripInvoice ride={ride} audience={audience} showPrintButton /> : null}
      </DialogContent>
    </Dialog>
  );
}
