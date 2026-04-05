import { handleTaxiApiRequest } from '@taxi/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const handle = (request: Request) => handleTaxiApiRequest(request);

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
