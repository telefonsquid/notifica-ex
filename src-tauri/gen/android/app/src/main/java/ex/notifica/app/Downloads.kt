package ex.notifica.app

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.widget.Toast

// The name the server gave the file, else the end of its address
private fun fileName(url: String, disposition: String?): String {
  val sent = Regex("filename\\*=UTF-8''([^;]+)").find(disposition.orEmpty())?.groupValues?.get(1)?.let { Uri.decode(it) }
  return (sent ?: Uri.parse(url).lastPathSegment ?: "download").replace('/', '_')
}

// The system fetches the file and shows its progress, with the page's session since files are private
fun saveToDownloads(context: Context, url: String, agent: String?, disposition: String?, type: String?) {
  if (!url.startsWith("http")) return

  // Attachments all arrive as plain bytes, the ending tells which app opens them
  val name = fileName(url, disposition)
  val known = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())

  val download = DownloadManager.Request(Uri.parse(url))
    .setTitle(name)
    .setMimeType(known ?: type)
    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
  CookieManager.getInstance().getCookie(url)?.let { download.addRequestHeader("Cookie", it) }
  agent?.let { download.addRequestHeader("User-Agent", it) }

  // Before Android 10 the shared folder takes a permission, the app's own does not
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) download.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
  else download.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, name)

  val started = try {
    context.getSystemService(DownloadManager::class.java).enqueue(download)
    true
  } catch (_: IllegalArgumentException) {
    false     // The download manager is switched off on this phone
  }
  Toast.makeText(context, if (started) "Downloading $name" else "Could not download $name", Toast.LENGTH_SHORT).show()
}
