import { imagekitAdminAPI } from '../../services/imagekitAdminApi';
import { isImageFile, prepareImageForUpload } from '../../utils/imageResize';

/**
 * 파일 → (브라우저 손질) → ImageKit 업로드 → URL.
 *   글(ART WORK · COMMONS)은 photos/usePhotoUploads 가 맡는다. 여기는 소개처럼 글이 아닌 화면용.
 */
export async function uploadImage(file: File, folder = '/site'): Promise<string> {
  const ready = await prepareImageForUpload(file);
  const result: { url: string } = await imagekitAdminAPI.uploadFile(ready.blob, ready.fileName, {
    folder,
    useUniqueFileName: true,
    pre: ready.pre,
  });
  return result.url;
}

export function imageFilesOf(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  return Array.from(dt.files || []).filter(isImageFile);
}
