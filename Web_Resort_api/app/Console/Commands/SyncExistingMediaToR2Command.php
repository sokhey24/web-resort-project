<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Http\File;
use Illuminate\Support\Facades\Storage;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

class SyncExistingMediaToR2Command extends Command
{
    protected $signature = 'r2:sync-existing-media
                            {--skip-existing : Skip files that already exist on the R2 disk}';

    protected $description = 'Upload all files from storage/app/public to Cloudflare R2, preserving relative paths';

    public function handle(): int
    {
        $localRoot = storage_path('app/public');

        if (! is_dir($localRoot)) {
            $this->error("Local public storage not found: {$localRoot}");

            return self::FAILURE;
        }

        $files = $this->collectFiles($localRoot);

        if ($files === []) {
            $this->warn('No files found under storage/app/public.');

            return self::SUCCESS;
        }

        $disk = Storage::disk('r2');
        $skipExisting = (bool) $this->option('skip-existing');

        $uploaded = 0;
        $skipped = 0;
        $failed = 0;
        $bytes = 0;

        $this->info('Syncing '.count($files).' file(s) to R2…');
        $bar = $this->output->createProgressBar(count($files));
        $bar->start();

        foreach ($files as $relativePath => $absolutePath) {
            try {
                if ($skipExisting && $disk->exists($relativePath)) {
                    $skipped++;
                    $bar->advance();
                    continue;
                }

                $directory = dirname($relativePath);
                $filename = basename($relativePath);
                if ($directory === '.') {
                    $directory = '';
                }

                $mime = mime_content_type($absolutePath) ?: 'application/octet-stream';

                $disk->putFileAs(
                    $directory,
                    new File($absolutePath),
                    $filename,
                    [
                        'visibility' => 'public',
                        'ContentType' => $mime,
                    ]
                );

                $uploaded++;
                $bytes += (int) filesize($absolutePath);
            } catch (\Throwable $e) {
                $failed++;
                $this->newLine();
                $this->error("Failed [{$relativePath}]: {$e->getMessage()}");
            }

            $bar->advance();
        }

        $bar->finish();
        $this->newLine(2);

        $this->table(
            ['Metric', 'Value'],
            [
                ['Total scanned', count($files)],
                ['Uploaded', $uploaded],
                ['Skipped (existing)', $skipped],
                ['Failed', $failed],
                ['Bytes uploaded', $this->formatBytes($bytes)],
            ]
        );

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }

    /**
     * @return array<string, string> relative path => absolute path
     */
    private function collectFiles(string $localRoot): array
    {
        $localRoot = rtrim(str_replace('\\', '/', $localRoot), '/');
        $files = [];

        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($localRoot, RecursiveDirectoryIterator::SKIP_DOTS)
        );

        /** @var SplFileInfo $file */
        foreach ($iterator as $file) {
            if (! $file->isFile()) {
                continue;
            }

            $absolute = str_replace('\\', '/', $file->getPathname());
            $relative = ltrim(substr($absolute, strlen($localRoot)), '/');

            if ($relative === '' || str_starts_with($relative, '.')) {
                continue;
            }

            $files[$relative] = $absolute;
        }

        ksort($files);

        return $files;
    }

    private function formatBytes(int $bytes): string
    {
        if ($bytes < 1024) {
            return "{$bytes} B";
        }
        if ($bytes < 1024 * 1024) {
            return round($bytes / 1024, 1).' KB';
        }
        if ($bytes < 1024 * 1024 * 1024) {
            return round($bytes / (1024 * 1024), 2).' MB';
        }

        return round($bytes / (1024 * 1024 * 1024), 2).' GB';
    }
}
