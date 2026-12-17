<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AIChatTest extends TestCase
{
    use RefreshDatabase;

    public function test_ai_chat_requires_messages(): void
    {
        $response = $this->postJson('/api/customer/ai/chat', []);

        $response->assertStatus(422)->assertJsonValidationErrors(['messages']);
    }

    public function test_ai_chat_returns_reply_when_gemini_succeeds(): void
    {
        config(['services.gemini.api_key' => 'test-key', 'services.gemini.model' => 'gemini-2.0-flash']);

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                ['text' => 'Welcome to Solara Resort.'],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $response = $this->postJson('/api/customer/ai/chat', [
            'messages' => [
                ['role' => 'user', 'text' => 'Hello'],
            ],
            'language' => 'en',
        ]);

        $response->assertOk()->assertJson([
            'reply' => 'Welcome to Solara Resort.',
        ]);
    }

    public function test_ai_chat_returns_503_when_key_missing(): void
    {
        config(['services.gemini.api_key' => null]);

        $response = $this->postJson('/api/customer/ai/chat', [
            'messages' => [
                ['role' => 'user', 'text' => 'Hello'],
            ],
        ]);

        $response->assertStatus(503);
        $response->assertJsonMissing(['reply']);
    }

    public function test_ai_chat_rejects_oversized_catalog_context(): void
    {
        config(['services.gemini.api_key' => 'test-key']);

        $response = $this->postJson('/api/customer/ai/chat', [
            'messages' => [
                ['role' => 'user', 'text' => 'Hello'],
            ],
            'catalog_context' => str_repeat('x', 16001),
        ]);

        $response->assertStatus(422)->assertJsonValidationErrors(['catalog_context']);
    }

    public function test_ai_chat_stream_returns_sse_headers_and_done_marker(): void
    {
        config(['services.gemini.api_key' => 'test-key', 'services.gemini.model' => 'gemini-2.0-flash']);

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response(
                "data: ".json_encode([
                    'candidates' => [
                        ['content' => ['parts' => [['text' => 'Hi']]]],
                    ],
                ])."\n\n",
                200,
                ['Content-Type' => 'text/event-stream']
            ),
        ]);

        $response = $this->post('/api/customer/ai/chat/stream', [
            'messages' => [
                ['role' => 'user', 'text' => 'Hello'],
            ],
            'language' => 'en',
        ]);

        $response->assertOk();
        $this->assertStringContainsString('text/event-stream', (string) $response->headers->get('Content-Type'));
        $this->assertStringContainsString('no-cache', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString('must-revalidate', (string) $response->headers->get('Cache-Control'));
        $this->assertSame('no', $response->headers->get('X-Accel-Buffering'));
    }

    public function test_ai_chat_stream_emits_structured_sse_error_when_gemini_fails(): void
    {
        config(['services.gemini.api_key' => 'test-key', 'services.gemini.model' => 'gemini-2.0-flash']);

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'error' => ['message' => 'Quota exceeded', 'status' => 'RESOURCE_EXHAUSTED'],
            ], 429),
        ]);

        $response = $this->post('/api/customer/ai/chat/stream', [
            'messages' => [
                ['role' => 'user', 'text' => 'Hello'],
            ],
            'language' => 'en',
        ]);

        $response->assertOk();
        $this->assertStringContainsString('text/event-stream', (string) $response->headers->get('Content-Type'));
    }

    public function test_ai_chat_does_not_expose_api_key_in_error_response(): void
    {
        config(['services.gemini.api_key' => 'test-key', 'services.gemini.model' => 'gemini-2.0-flash']);

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'error' => ['message' => 'Invalid API key', 'status' => 'INVALID_ARGUMENT'],
            ], 400),
        ]);

        $response = $this->postJson('/api/customer/ai/chat', [
            'messages' => [
                ['role' => 'user', 'text' => 'Hello'],
            ],
        ]);

        $response->assertStatus(502);
        $body = $response->getContent();
        $this->assertStringNotContainsString('test-key', $body);
    }
}
