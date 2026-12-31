import Foundation
import Security

/// Native-only generic passwords, scoped to this service and accessible only while the device is unlocked.
public struct KeychainStore {
    public enum Failure: Error { case invalidInput, status(OSStatus) }
    private let service: String

    public init(service: String) throws {
        guard !service.isEmpty else { throw Failure.invalidInput }
        self.service = service
    }

    private func query(_ account: String) throws -> [String: Any] {
        guard !account.isEmpty else { throw Failure.invalidInput }
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }

    public func read(_ account: String) throws -> Data? {
        var request = try query(account)
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &item)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = item as? Data else { throw Failure.status(status) }
        return data
    }

    public func write(_ account: String, data: Data) throws {
        let identity = try query(account)
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let request = identity.merging(attributes) { _, new in new }
        var status = SecItemAdd(request as CFDictionary, nil)
        if status == errSecDuplicateItem {
            status = SecItemUpdate(identity as CFDictionary, attributes as CFDictionary)
        }
        guard status == errSecSuccess else { throw Failure.status(status) }
    }

    public func delete(_ account: String) throws {
        let identity = try query(account)
        let status = SecItemDelete(identity as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.status(status) }
    }
}
