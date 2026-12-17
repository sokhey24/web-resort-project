<?php

namespace App\Http\Controllers\Api\Payment;

use App\Http\Controllers\Controller;
use App\Services\CardPayWayPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class CardPayWayWebhookController extends Controller
{
    public function __construct(protected CardPayWayPaymentService $payway) {}

    /**
     * PayWay server IPN — must verify merchant hash before settling ledger.
     */
    public function callback(Request $request): Response
    {
        $this->payway->handleCallback($request->all(), $request->headers->all());

        return response('OK', 200);
    }

    /**
     * Browser redirect target; may only update UX — settlement should rely on callback + sync.
     */
    public function return(Request $request): JsonResponse
    {
        $result = $this->payway->handleReturn($request->query(), $request->all());

        return response()->json($result);
    }
}