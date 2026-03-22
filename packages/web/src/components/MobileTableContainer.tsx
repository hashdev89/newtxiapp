import { TableContainer, type TableContainerProps } from '@mui/material';

/**
 * Horizontal scroll for data tables on narrow screens — mobile-friendly swipe.
 */
export default function MobileTableContainer({ children, sx, ...props }: TableContainerProps) {
  return (
    <TableContainer
      sx={{
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        maxWidth: '100%',
        '&::-webkit-scrollbar': { height: 6 },
        '&::-webkit-scrollbar-thumb': {
          borderRadius: 3,
          bgcolor: 'action.hover',
        },
        ...sx,
      }}
      {...props}
    >
      {children}
    </TableContainer>
  );
}
