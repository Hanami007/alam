<?php
session_start();

$clientID = "25a70e4102714a07b028077f639e5d9c"; // แก้ clientID เป็นของตัวเอง
$tokenUrl = "https://sso.mju.ac.th/token.aspx";
$signinUrl = "https://sso.mju.ac.th/signin.aspx?cid=" . urlencode($clientID);

// ตรวจสอบว่ามีค่า 'ac' ส่งมาหรือไม่
if (isset($_GET['ac']) && !empty($_GET['ac'])) {
    $code = $_GET['ac'];

    // เตรียมข้อมูล JSON
    $postData = array(
        "clientID" => $clientID,
        "code" => $code
    );
    $jsonData = json_encode($postData);

    // เริ่มต้น cURL
    $ch = curl_init($tokenUrl);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, array('Content-Type: application/json'));
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $jsonData);

    // ส่ง request
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($httpCode == 200 && $response) {
        $ssoData = json_decode($response, true); // แปลง JSON เป็น array

        // เก็บข้อมูลใน session
        $_SESSION['ses_person_citizen'] = $ssoData['citizenID'] ?? '';
        $_SESSION['ses_human_id'] = $ssoData['humanID'] ?? '';
        $_SESSION['ses_person_photo'] = $ssoData['pictureUrl'] ?? '';
        $_SESSION['ses_person_nameShortTH'] = $ssoData['name'] ?? '';

        if (!empty($ssoData['personID']) && is_numeric($ssoData['personID'])) {
            $_SESSION['ses_person_ID'] = $ssoData['personID'];
        }

        if (!empty($ssoData['studentID']) && is_numeric($ssoData['studentID'])) {
            $_SESSION['ses_student_id'] = $ssoData['studentID'];
        }

        $_SESSION['ses_sys_sso'] = 'sso';

        // redirect ตามประเภทผู้ใช้
        if (!empty($ssoData['personID'])) {
            header("Location: dashboard.php");
            exit;
        } elseif (!empty($ssoData['studentID'])) {
            header("Location: student/dashboard.php");
            exit;
        } else {
            header("Location: " . $signinUrl);
            exit;
        }
    } else {
        // กรณี request ไม่สำเร็จ
        header("Location: " . $signinUrl);
        exit;
    }
} else {
    // ถ้าไม่มี code ส่งมา
    header("Location: " . $signinUrl);
    exit;
}
?>
