import { supabase } from "@/lib/supabase";

export function uploadFileWithProgress(
  bucket: string,
  path: string,
  file: File,
  onProgress: (loaded: number, total: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        reject(error);
        return;
      }
      const accessToken = data.session?.access_token;
      if (!accessToken) {
        reject(new Error("Your session expired. Sign in again to finish uploading."));
        return;
      }
      const storageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!storageUrl || !anonKey) {
        reject(new Error("Supabase Storage is not configured."));
        return;
      }

      const objectPath = path.split("/").map(encodeURIComponent).join("/");
      const request = new XMLHttpRequest();
      request.open("POST", `${storageUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`);
      request.setRequestHeader("apikey", anonKey);
      request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
      request.setRequestHeader("Content-Type", file.type || "application/octet-stream");
      request.setRequestHeader("x-upsert", "false");
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded, event.total);
      };
      request.onerror = () => reject(new Error("Network error while uploading your file."));
      request.onabort = () => reject(new Error("Upload was interrupted."));
      request.onload = () => {
        if (request.status < 200 || request.status >= 300) {
          let message = `Storage upload failed (${request.status}).`;
          try {
            const response = JSON.parse(request.responseText) as { message?: unknown; error?: unknown };
            const detail = response.message ?? response.error;
            if (typeof detail === "string") message = detail;
          } catch {
            if (request.responseText) message = request.responseText;
          }
          reject(new Error(message));
          return;
        }
        resolve(supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl);
      };
      request.send(file);
    }).catch((sessionError: unknown) => reject(sessionError));
  });
}
