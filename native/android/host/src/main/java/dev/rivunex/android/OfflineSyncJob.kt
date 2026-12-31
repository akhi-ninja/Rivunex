package dev.rivunex.android

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors
import java.util.concurrent.FutureTask

/** Opt-in, one-shot job. Applications own the durable queue, authentication and transport. */
abstract class OfflineSyncJob : JobService() {
    enum class Outcome { COMPLETE, RETRY }

    /** Runs on a worker. Stop promptly on cancellation and return only after committing progress. */
    protected abstract fun sync(params: JobParameters, cancellation: CancellationSignal): Outcome

    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private class Run(val signal: CancellationSignal, val task: FutureTask<Unit>) {
        fun cancel() {
            task.cancel(true)
            signal.cancel()
        }
    }
    private val running = mutableMapOf<Int, Run>()

    final override fun onStartJob(params: JobParameters): Boolean {
        val id = params.jobId
        val signal = CancellationSignal()
        val task = FutureTask<Unit> {
            val outcome = try { sync(params, signal) } catch (_: Exception) { Outcome.RETRY }
            main.post {
                // A stopped or replaced job must never finish a newer run of the same ID.
                if (running[id]?.signal === signal) {
                    running.remove(id)
                    jobFinished(params, !signal.isCanceled && outcome == Outcome.RETRY)
                }
            }
            Unit
        }
        running.put(id, Run(signal, task))?.cancel()
        worker.execute(task)
        return true
    }

    final override fun onStopJob(params: JobParameters): Boolean {
        running.remove(params.jobId)?.cancel() ?: return false
        return Build.VERSION.SDK_INT < 31 ||
            (params.stopReason != JobParameters.STOP_REASON_CANCELLED_BY_APP &&
                params.stopReason != JobParameters.STOP_REASON_USER)
    }

    final override fun onDestroy() {
        running.values.forEach { it.cancel() }
        running.clear()
        worker.shutdownNow()
        super.onDestroy()
    }

    companion object {
        internal fun request(context: Context, service: Class<out OfflineSyncJob>, id: Int, unmetered: Boolean): JobInfo {
            require(id >= 0) { "Expected a nonnegative job ID" }
            return JobInfo.Builder(id, ComponentName(context, service))
                .setRequiredNetworkType(if (unmetered) JobInfo.NETWORK_TYPE_UNMETERED else JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(30_000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build()
        }

        private fun scheduler(context: Context) = checkNotNull(context.getSystemService(JobScheduler::class.java))

        fun schedule(context: Context, service: Class<out OfflineSyncJob>, id: Int, unmetered: Boolean = false): Boolean =
            scheduler(context).schedule(request(context, service, id, unmetered)) == JobScheduler.RESULT_SUCCESS

        fun cancel(context: Context, id: Int) = scheduler(context).cancel(id)
    }
}
