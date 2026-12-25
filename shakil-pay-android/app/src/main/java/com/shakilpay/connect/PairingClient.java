package com.shakilpay.connect;

import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

final class PairingClient {
    static final class PairResult { final String origin; final String token; PairResult(String o, String t) { origin=o; token=t; } }
    private PairingClient() {}

    static PairResult claim(String origin, String oneTimeToken) throws Exception {
        if (origin == null || !origin.startsWith("https://") || origin.contains("@")) throw new IllegalArgumentException("শুধু নিরাপদ HTTPS ওয়েবসাইট যুক্ত করা যাবে।");
        URL url = new URL(origin + "/api/payment-sms/pairing/claim");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestMethod("POST"); connection.setConnectTimeout(12000); connection.setReadTimeout(12000); connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8"); connection.setRequestProperty("Accept", "application/json");
        byte[] body = new JSONObject().put("token", oneTimeToken).toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream stream = connection.getOutputStream()) { stream.write(body); }
        int code = connection.getResponseCode();
        BufferedReader reader = new BufferedReader(new InputStreamReader(code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream(), StandardCharsets.UTF_8));
        StringBuilder content = new StringBuilder(); String line; while ((line = reader.readLine()) != null) content.append(line); reader.close();
        JSONObject response = new JSONObject(content.toString());
        if (code < 200 || code >= 300 || !response.optBoolean("ok")) throw new IllegalStateException(response.optString("error", "QR মেয়াদ শেষ হয়েছে। নতুন QR তৈরি করুন।"));
        String pairedOrigin = response.optString("siteOrigin", origin).replaceAll("/+$", "");
        if (!pairedOrigin.equalsIgnoreCase(origin.replaceAll("/+$", ""))) throw new IllegalStateException("QR-এ ওয়েবসাইটের ঠিকানা মিলছে না।");
        String accessToken = response.optString("accessToken", "");
        if (accessToken.isEmpty()) throw new IllegalStateException("সার্ভার নিরাপদ সংযোগ টোকেন দেয়নি।");
        return new PairResult(pairedOrigin, accessToken);
    }
}
