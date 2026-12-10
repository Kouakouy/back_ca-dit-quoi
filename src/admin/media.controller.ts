import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import {
  Controller,
  Get,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiError } from '../http';
import { AdminGuard } from './admin.guard';

const maxImageBytes = 5 * 1024 * 1024;
const imageExtensions: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

interface UploadedImage {
  mimetype: string;
  buffer: Buffer;
}

class UploadedMediaDto {
  @ApiProperty({ example: '/media/6bd99c30-3467-4cb9-a59f-67c5d972b27e.jpg' })
  mediaUrl!: string;
}

function mediaDirectory() {
  return resolve(
    process.env.MEDIA_STORAGE_PATH ??
      join(__dirname, '..', '..', 'uploads', 'questions'),
  );
}

function hasValidSignature(file: UploadedImage) {
  const bytes = file.buffer;
  if (file.mimetype === 'image/jpeg') {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (file.mimetype === 'image/png') {
    return (
      bytes.length >= 8 &&
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    );
  }
  if (file.mimetype === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

@Controller('admin/media')
@ApiTags('Administration · médias')
@ApiBearerAuth()
@UseGuards(AdminGuard)
export class AdminMediaController {
  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiCreatedResponse({ type: UploadedMediaDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: maxImageBytes, files: 1 },
      fileFilter: (_request, file, callback) =>
        callback(null, Boolean(imageExtensions[file.mimetype])),
    }),
  )
  async upload(
    @UploadedFile() file?: UploadedImage,
  ): Promise<UploadedMediaDto> {
    if (!file || !hasValidSignature(file)) {
      throw new ApiError(
        400,
        'INVALID_IMAGE',
        'Choisis une image JPEG, PNG ou WebP valide.',
      );
    }
    if (file.buffer.length > maxImageBytes) {
      throw new ApiError(
        413,
        'IMAGE_TOO_LARGE',
        'L’image doit peser 5 Mo maximum.',
      );
    }
    const filename = `${randomUUID()}${imageExtensions[file.mimetype]}`;
    const directory = mediaDirectory();
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, filename), file.buffer, { flag: 'wx' });
    return { mediaUrl: `/media/${filename}` };
  }
}

@Controller('media')
@ApiTags('Médias')
export class MediaController {
  @Get(':filename')
  @ApiOkResponse({ description: 'Image publique associée à une question.' })
  async read(
    @Param('filename') filename: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/.test(
        filename,
      )
    ) {
      throw new ApiError(404, 'MEDIA_NOT_FOUND', 'Image introuvable.');
    }
    const directory = mediaDirectory();
    let content: Buffer;
    try {
      content = await readFile(join(directory, filename));
    } catch {
      throw new ApiError(404, 'MEDIA_NOT_FOUND', 'Image introuvable.');
    }
    const extension = extname(filename);
    const mimeType =
      extension === '.jpg' ? 'image/jpeg' : `image/${extension.slice(1)}`;
    response.setHeader('Content-Type', mimeType);
    response.setHeader('Content-Disposition', 'inline');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(content, {
      type: mimeType,
      disposition: 'inline',
      length: content.length,
    });
  }
}
