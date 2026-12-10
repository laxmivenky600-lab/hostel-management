import cron from 'node-cron';
import { generateMissingMonthlyFees } from '../services/feeService.js';
import { runDueRemindersJob } from '../services/whatsappService.js';
import { runDueVoiceCallsJob } from '../services/voiceService.js';

let started = false;

export function startScheduledJobs() {
  if (started) return;
  started = true;

  // Daily at 08:30 AM local time:
  // 1. Generate any missing monthly fees for active students (respecting individual due dates & leaving dates)
  // 2. Send due/overdue WhatsApp reminders if WhatsApp Cloud API is configured
  // 3. Place automated voice reminder calls if enabled & recording saved
  cron.schedule('30 8 * * *', async () => {
    try {
      const feeResult = await generateMissingMonthlyFees();
      console.log(
        `[Cron] Fee sync complete (${feeResult.targetMonth}): ${feeResult.feesCreated} created.`
      );
      const waResult = await runDueRemindersJob();
      console.log(`[Cron] WhatsApp reminder check: ${waResult.message}`);

      const voiceResult = await runDueVoiceCallsJob();
      console.log(`[Cron] Voice call reminder check: ${voiceResult.message}`);
    } catch (error) {
      console.error('[Cron] Daily job error:', error.message);
    }
  });

  console.log('Scheduled daily fee generation, WhatsApp & voice reminder job (08:30 AM).');
}
