import type { ReportReason } from '@/domain/reports'
import { supabase } from './supabase'

/**
 * Returns the new report id, or null when this user already reported the same
 * target. Null is SUCCESS, not failure -- the UI acknowledges either way.
 */
export async function reportContent(
  targetType: 'post' | 'user' | 'comment',
  targetId: string,
  reason: ReportReason,
  details = ''
): Promise<string | null> {
  const { data, error } = await supabase.rpc('report_content', {
    p_target_type: targetType,
    p_target_id: targetId,
    p_reason: reason,
    p_details: details,
  })
  if (error) throw error
  return (data as string) ?? null
}
