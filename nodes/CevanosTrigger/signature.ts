import { createHmac, timingSafeEqual } from 'crypto';

/** How old a delivery may be. Cevanos signs each attempt when it sends it, so a
 * genuine delivery is seconds old; an older one is a replay. */
export const TOLERANCE_SECONDS = 300;

/**
 * Whether `header` (`CXOps-Signature: t=<unix>,v1=<hex>`) is Cevanos's HMAC-SHA256
 * of `<t>.<raw body>` under the webhook's secret, made within the tolerance.
 */
export function isGenuine(
	secret: string,
	header: string | undefined,
	rawBody: Buffer | undefined,
	nowSeconds: number,
): boolean {
	if (!secret || !header || !rawBody) return false;
	const parts = new Map<string, string>();
	for (const piece of header.split(',')) {
		const at = piece.indexOf('=');
		if (at > 0) parts.set(piece.slice(0, at).trim(), piece.slice(at + 1).trim());
	}
	const t = parts.get('t');
	const v1 = parts.get('v1');
	if (!t || !v1 || !/^\d+$/.test(t) || !/^[0-9a-f]{64}$/.test(v1)) return false;
	if (Math.abs(nowSeconds - Number(t)) > TOLERANCE_SECONDS) return false;
	const expected = createHmac('sha256', secret)
		.update(Buffer.concat([Buffer.from(`${t}.`, 'utf8'), rawBody]))
		.digest();
	return timingSafeEqual(expected, Buffer.from(v1, 'hex'));
}
