"""Cloud MySQL needs TLS; local XAMPP doesn't. The connection link's ssl-mode decides."""
import ssl

from app.db import mysql_ssl


def test_local_xampp_is_plain():
    assert mysql_ssl("mysql://root:@127.0.0.1:3306/smile") is None
    assert mysql_ssl("mysql://root:@localhost/smile") is None


def test_cloud_defaults_to_full_verification():
    ctx = mysql_ssl("mysql://u:p@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/smile")
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname is True


def test_aiven_style_required_encrypts_without_checking():
    ctx = mysql_ssl("mysql://avnadmin:p@mysql-x.aivencloud.com:12345/defaultdb?ssl-mode=REQUIRED")
    assert ctx.verify_mode == ssl.CERT_NONE and ctx.check_hostname is False


def test_modes_and_spellings():
    assert mysql_ssl("mysql://u:p@db.example.com/x?ssl-mode=DISABLED") is None
    assert mysql_ssl("mysql://u:p@db.example.com/x?sslmode=verify_ca").verify_mode == ssl.CERT_REQUIRED
    assert mysql_ssl("mysql://u:p@127.0.0.1/x?ssl=true").verify_mode == ssl.CERT_NONE
