package sk.tiket.updater

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Its own class, so that it does not clash with the providers of other libraries. */
class UpdateFileProvider : FileProvider()

private class BadFile(why: String) : CodedException("ERR_UPDATE_FILE", why, null)
private class NoConnection(cause: Throwable) : CodedException("ERR_UPDATE_NETWORK", "The update could not be downloaded", cause)

/** Downloads an update, checks it and hands it to Android's installer. */
class UpdaterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val folder: File
    get() = File(context.cacheDir, "updates")
  private val apk: File
    get() = File(folder, "update.apk")

  override fun definition() = ModuleDefinition {
    Name("TiketUpdater")
    Events("progress")

    Function("canInstall") {
      // Before Android 8 the installer itself asks about unknown sources.
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()
    }

    AsyncFunction("openInstallSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        open(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")))
      }
    }

    AsyncFunction("download") Coroutine { url: String, sha256: String ->
      withContext(Dispatchers.IO) { download(url, sha256) }
    }

    AsyncFunction("install") {
      if (!apk.exists()) throw BadFile("Nothing has been downloaded")
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
      open(
        Intent(Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      )
    }
  }

  private fun open(intent: Intent) = context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))

  private fun download(url: String, sha256: String) {
    if (!url.startsWith("https://")) throw BadFile("Not a secure address")
    val part = File(folder, "update.part")
    try {
      folder.mkdirs()
      apk.delete()
      val digest = fetch(url, part)
      if (!digest.equals(sha256, ignoreCase = true)) throw BadFile("Wrong checksum")
      check(part)
      if (!part.renameTo(apk)) throw BadFile("Could not be saved")
    } catch (e: IOException) {
      throw NoConnection(e)
    } finally {
      part.delete()
    }
  }

  /** Returns the SHA-256 of what was written. */
  private fun fetch(url: String, target: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = 30_000
    connection.readTimeout = 30_000
    try {
      if (connection.responseCode != 200) throw IOException("HTTP ${connection.responseCode}")
      val total = connection.contentLengthLong
      var received = 0L
      var shown = 0L
      connection.inputStream.use { input ->
        target.outputStream().use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            output.write(buffer, 0, count)
            digest.update(buffer, 0, count)
            received += count
            val percent = if (total > 0) received * 100 / total else 0
            if (percent > shown) {
              shown = percent
              sendEvent("progress", mapOf("fraction" to percent / 100.0))
            }
          }
        }
      }
    } finally {
      connection.disconnect()
    }
    return hex(digest)
  }

  /** Android checks the signature too, but only after the user has agreed, and explains it badly. */
  private fun check(file: File) {
    val packages = context.packageManager
    val mine = packages.getPackageInfo(context.packageName, signatureFlag)
    val update = packages.getPackageArchiveInfo(file.path, signatureFlag) ?: throw BadFile("Not an app")
    if (update.packageName != mine.packageName) throw BadFile("Another app")
    if (PackageInfoCompat.getLongVersionCode(update) <= PackageInfoCompat.getLongVersionCode(mine)) throw BadFile("Not newer")
    val signers = signers(mine)
    if (signers.isEmpty() || signers != signers(update)) throw BadFile("Signed by somebody else")
  }

  @Suppress("DEPRECATION")
  private val signatureFlag =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      // Both, because some versions leave signingInfo empty for a file.
      PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES
    } else {
      PackageManager.GET_SIGNATURES
    }

  @Suppress("DEPRECATION")
  private fun signers(info: PackageInfo): Set<String> {
    val modern = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.signingInfo?.apkContentsSigners else null
    val found = if (modern.isNullOrEmpty()) info.signatures else modern
    return found.orEmpty().map { hex(MessageDigest.getInstance("SHA-256").apply { update(it.toByteArray()) }) }.toSet()
  }

  private fun hex(digest: MessageDigest) = digest.digest().joinToString("") { "%02x".format(it) }
}
