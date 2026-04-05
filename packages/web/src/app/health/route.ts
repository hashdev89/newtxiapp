import { getHealthJson } from '@taxi/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(getHealthJson());
}
