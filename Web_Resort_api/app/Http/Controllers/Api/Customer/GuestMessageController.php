<?php

namespace App\Http\Controllers\Api\Customer;

use App\Http\Controllers\Controller;
use App\Http\Requests\Customer\IndexGuestMessagesRequest;
use App\Services\GuestMessageService;
use Illuminate\Http\JsonResponse;

class GuestMessageController extends Controller
{
    public function __construct(protected GuestMessageService $guestMessages) {}

    public function index(IndexGuestMessagesRequest $request): JsonResponse
    {
        $result = $this->guestMessages->paginateForUser(
            $request->user(),
            $request->validated()
        );

        return response()->json($result);
    }
}