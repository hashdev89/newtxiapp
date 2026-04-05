'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { taxiApi, type Driver, type OtpPurpose } from '@taxi/shared';
import {
  Alert,
  Box,
  Button,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

export type OtpVerifiedResult = { rider: Driver } | { verifiedPhone: string };

type Props = {
  purpose: OtpPurpose;
  /** Controlled phone (spaces / + ok). */
  phone: string;
  onPhoneChange: (value: string) => void;
  onVerified: (result: OtpVerifiedResult) => void;
  /** Extra copy under the title. */
  description?: ReactNode;
  /** If true, phone field is read-only (e.g. after verify on track page). */
  phoneDisabled?: boolean;
};

/**
 * Demo OTP: with `SHOW_OTP_IN_RESPONSE=1` the API returns `devOtp` and we prefill the 6-digit field.
 * Otherwise the hint points you to server logs.
 */
export default function OtpPhoneVerify({
  purpose,
  phone,
  onPhoneChange,
  onVerified,
  description,
  phoneDisabled,
}: Props) {
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    setCode('');
    setError(null);
    setHint(null);
    setDevOtp(null);
    setSent(false);
  }, [phone]);

  const digitsLen = phone.replace(/\D/g, '').length;
  const canSend = digitsLen >= 6 && !sending;

  const handleSend = async () => {
    setError(null);
    setHint(null);
    setDevOtp(null);
    setCode('');
    setSending(true);
    try {
      const res = await taxiApi.sendOtp(phone, purpose);
      setSent(true);
      if (res.demoHint) setHint(res.demoHint);
      if (res.devOtp) {
        const digits = res.devOtp.replace(/\D/g, '').slice(0, 6);
        setDevOtp(digits);
        setCode(digits);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send code');
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async () => {
    setError(null);
    setVerifying(true);
    try {
      const result = await taxiApi.verifyOtp(phone, code, purpose);
      if (purpose === 'rider' && 'rider' in result) {
        onVerified({ rider: result.rider });
        return;
      }
      if (purpose === 'customer' && 'verifiedPhone' in result) {
        onVerified({ verifiedPhone: result.verifiedPhone });
        return;
      }
      setError('Unexpected response from server');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed');
    } finally {
      setVerifying(false);
    }
  };

  const title =
    purpose === 'rider'
      ? 'Verify your driver phone'
      : 'Verify your phone number';

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        {description ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {description}
          </Typography>
        ) : null}
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-start' }}>
        <TextField
          label="Phone number"
          value={phone}
          onChange={(e) => onPhoneChange(e.target.value)}
          disabled={phoneDisabled}
          fullWidth
          autoComplete="tel"
          placeholder={purpose === 'rider' ? '+94 77 111 2222' : 'e.g. 0771234567'}
        />
        <Button
          variant="outlined"
          onClick={() => void handleSend()}
          disabled={!canSend || phoneDisabled}
          fullWidth
          sx={{ mt: { xs: 0, sm: 0.5 }, flexShrink: 0, maxWidth: { sm: 200 } }}
        >
          {sending ? 'Sending…' : sent ? 'Resend code' : 'Send code'}
        </Button>
      </Stack>

      {hint && !error ? (
        <Alert severity={devOtp ? 'warning' : 'info'}>
          {hint}
          {devOtp ? ' The code has been filled in the 6-digit code field below.' : null}
        </Alert>
      ) : null}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-start' }}>
        <TextField
          label="6-digit code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputProps={{ inputMode: 'numeric', maxLength: 6 }}
          fullWidth
          sx={{ maxWidth: { xs: '100%', sm: 200 } }}
          autoComplete="one-time-code"
        />
        <Button
          variant="contained"
          onClick={() => void handleVerify()}
          disabled={code.length !== 6 || verifying}
          fullWidth
          sx={{ mt: { xs: 0, sm: 0.5 }, maxWidth: { sm: 200 } }}
        >
          {verifying ? 'Checking…' : 'Verify'}
        </Button>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
